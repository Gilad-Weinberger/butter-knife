import "server-only";
import { z } from "zod";
import {
  FILE_ORIGINS,
  UPLOAD_MAX_BYTES,
  type AssignmentFiles,
  type ChooseFiles,
  type MoodleHomework,
  type SavedFiles,
  type SubmitBody,
  type SubmitReason,
  type SubmitResult,
  type UploadReceipt,
} from "@/shared/contracts/moodle-homework";
import { allowedExtensions, typeAllowed, validFileName } from "@/shared/domain/file-types";
import { FILE_MODULES } from "@/shared/domain/moodle-files";
import { moodleActivityUrl } from "@/shared/domain/moodle-status";
import { MOODLE_SUBMIT_ENABLED } from "@/shared/moodle-submit-switch";
import type { Session } from "../auth/session";
import { AppError, fromDbError, notFound } from "../http/errors";
import { seal, signFor, unseal } from "../http/seal";
import { findFiles, missingFiles, moodleFeed, syncFiles, type FoundFile, type FoundFiles } from "../ingest/assignment-files";
import { FeedFetchError, downloadFromMoodle } from "../ingest/fetcher";
import { courseItems, findActivity, readAssign, readSubmission, type Assign, type Submission } from "../ingest/moodle-homework";
import { finalizeSubmission, saveSubmission, uploadFile } from "../ingest/moodle-submit";
import { siteInfo } from "../ingest/moodle-ws";
import { markSubmitted, wsContext, type StudentMoodle } from "../ingest/ws-context";
import { track } from "../observability/analytics";
import { logger } from "../observability/logger";
import { getItem, patchState } from "./planning.service";

/**
 * An assignment's files, and handing it in, with the student's own Moodle key (docs/adr/0007).
 * Files only pass through: never stored, and their names never logged. A sync saves the list of an
 * assignment's files (server/ingest/assignment-files.ts), so it shows at once. The key never leaves the server.
 */

interface Homework {
  /** Moodle's calendar event. */
  eventId: string;
  title: string;
  url: string | null;
  moodle: StudentMoodle | null;
}

/** Read as the student (RLS): someone else's assignment is a 404. */
async function load(session: Session, id: string): Promise<Homework> {
  const { data, error } = await session.db.from("assignments").select("title, source, external_id, semester, url, removed_at").eq("id", id).maybeSingle();
  if (error) throw fromDbError(error, "Assignment");
  if (!data || data.source !== "moodle" || !data.external_id || data.removed_at) throw notFound("Assignment");
  return { eventId: data.external_id, title: data.title, url: data.url, moodle: await wsContext(session.userId, data.semester) };
}

/** A refused key is a lost connection. A missing permission on this one activity isn't, and never marks the connection broken. */
const DENIED = new Set(["accessexception", "nopermissions", "nopermission", "servicenotavailable", "requireloginerror", "coursehidden", "activityishidden", "notingroup"]);
const isDenied = (e: unknown) => e instanceof FeedFetchError && e.code !== undefined && DENIED.has(e.code);
const isSignedOut = (e: unknown) => e instanceof FeedFetchError && e.errorClass === "auth" && !isDenied(e);

function unreachable(e: unknown): never {
  if (!(e instanceof FeedFetchError)) throw e;
  logger.warn("moodle_homework.failed", { class: e.errorClass, message: e.message });
  throw new AppError("feed_unreachable", "We couldn't reach Moodle. Try again in a minute.");
}

// --- can it be handed in here? ---------------------------------------------------------------

const NEEDED = ["mod_assign_save_submission", "mod_assign_get_submission_status", "mod_assign_get_assignments"];
/** Loaded together: what the student sees, and what submitting checks again. */
interface Ready {
  moodle: StudentMoodle;
  assign: Assign;
  submission: Submission;
}

/** Why Moodle itself is needed, or null. Pure. */
export function submitReason(a: Assign, s: Submission, functions: readonly string[], nowSec: number): SubmitReason | null {
  // An older Moodle that lists no functions is simply tried.
  if (functions.length > 0 && [...NEEDED, ...(a.drafts ? ["mod_assign_submit_for_grading"] : [])].some((f) => !functions.includes(f))) return "unsupported";
  if (!a.takesFiles || a.otherTypes || allowedExtensions(a.fileTypes) === "unknown") return "other_type";
  if (a.opensAt > nowSec) return "not_open";
  if (a.cutoffAt > 0 && nowSec > Math.max(a.cutoffAt, s.extendedTo)) return "closed";
  if (!s.canEdit) return "locked";
  if (a.statementRequired && !a.statement) return "statement_unavailable";
  return null;
}

const nowSeconds = () => Math.floor(Date.now() / 1000);
const iso = (sec: number) => (sec > 0 ? new Date(sec * 1000).toISOString() : null);

async function check(h: Homework): Promise<{ view: MoodleHomework; ready: Ready | null }> {
  const closed = (reason: SubmitReason, url = h.url) => ({
    view: { reason, url, maxFiles: 0, maxBytes: null, extensions: null, late: false, team: false, statement: null, current: null },
    ready: null,
  });
  if (!MOODLE_SUBMIT_ENABLED) return closed("off");
  if (!h.moodle) return closed("not_connected");
  const moodle = h.moodle;
  try {
    const [{ functions }, activity] = await Promise.all([siteInfo(moodle), findActivity(moodle, h.eventId)]);
    if (activity?.module !== "assign") return closed("not_assignment");
    const [assign, submission] = await Promise.all([readAssign(moodle, activity), readSubmission(moodle, activity.instance)]);
    if (!assign) return closed("not_assignment");
    const url = new URL(`/mod/assign/view.php?id=${assign.cmid}`, moodle.wwwroot).toString();
    const reason = submitReason(assign, submission, functions, nowSeconds());
    const extensions = allowedExtensions(assign.fileTypes);
    return {
      view: {
        reason,
        url,
        maxFiles: assign.maxFiles,
        maxBytes: assign.maxBytes || null,
        extensions: extensions === "unknown" ? null : extensions,
        late: assign.dueAt > 0 && nowSeconds() > Math.max(assign.dueAt, submission.extendedTo),
        team: submission.team,
        statement: assign.statementRequired ? assign.statement : null,
        current: submission.status && submission.status !== "new" ? { status: submission.status, files: submission.files, modifiedAt: iso(submission.modified) } : null,
      },
      ready: reason === null ? { moodle, assign, submission } : null,
    };
  } catch (e) {
    if (isSignedOut(e)) return closed("not_connected");
    if (isDenied(e)) return closed("unsupported");
    return unreachable(e);
  }
}

export async function getHomework(session: Session, id: string): Promise<MoodleHomework> {
  return (await check(await load(session, id))).view;
}

// --- uploading ----------------------------------------------------------------------------------

const RECEIPT = "moodle-upload";
const RECEIPT_MINUTES = 30;
/**
 * Proof that these files are in the student's upload area on Moodle. Submitting an empty or expired
 * area would erase what they handed in before, so nothing is submitted without one.
 */
const Receipt = z.object({
  u: z.string(), // student
  a: z.string(), // assignment
  i: z.number().int().positive(), // Moodle's upload area
  f: z.array(z.tuple([z.string(), z.number().int()])).min(1), // names and sizes
  e: z.number(), // expiry, unix seconds
});
export type ReceiptData = z.infer<typeof Receipt>;

export const sealReceipt = (r: ReceiptData) => seal(RECEIPT, r);
export function openReceipt(sealed: string, userId: string, assignmentId: string, nowSec = nowSeconds()): ReceiptData | null {
  const r = Receipt.safeParse(unseal(RECEIPT, sealed));
  return r.success && r.data.u === userId && r.data.a === assignmentId && r.data.e > nowSec ? r.data : null;
}
const receiptExpired = () => new AppError("moodle_attempt_expired", "The upload expired. Choose the files again.");

/** One file into the student's own upload area on Moodle. Nothing is handed in yet. */
export async function upload(session: Session, id: string, file: { name: string; bytes: Buffer }, before: string | null): Promise<UploadReceipt> {
  if (!validFileName(file.name) || file.bytes.length === 0) throw new AppError("validation_failed", "This file can't be sent");
  if (file.bytes.length > UPLOAD_MAX_BYTES) throw new AppError("payload_too_large");
  const h = await load(session, id);
  if (!MOODLE_SUBMIT_ENABLED || !h.moodle) throw new AppError("conflict", "Can't be handed in here");
  const prior = before ? openReceipt(before, session.userId, id) : null;
  if (before && !prior) throw receiptExpired();
  try {
    const done = await uploadFile(h.moodle, prior?.i ?? 0, file);
    if (prior && done.area !== prior.i) throw new FeedFetchError("upstream", "moodle: upload: another area");
    const files: Array<[string, number]> = [...(prior?.f ?? []), [done.name, file.bytes.length]];
    return {
      receipt: sealReceipt({ u: session.userId, a: id, i: done.area, f: files, e: nowSeconds() + RECEIPT_MINUTES * 60 }),
      files: files.map(([name, size]) => ({ name, size })),
    };
  } catch (e) {
    return unreachable(e);
  }
}

// --- handing in ------------------------------------------------------------------------------------

/** Moodle has exactly these files, saved after `before`. */
export function sameFiles(receipt: ReceiptData, now: Submission, before: Submission): boolean {
  if (now.modified === before.modified && before.status !== null && before.status !== "new" && now.modified > 0) return false; // still the old one
  const key = (name: string, size: number) => `${size}/${name.normalize("NFC")}`;
  const want = receipt.f.map(([n, s]) => key(n, s)).sort();
  const have = now.files.map((f) => key(f.name, f.size)).sort();
  return want.length === have.length && want.every((x, i) => x === have[i]);
}

/** Moodle still has what it had. */
export function unchanged(now: Submission, before: Submission): boolean {
  const empty = (s: Submission) => (s.status === null || s.status === "new") && s.files.length === 0;
  const list = (s: Submission) => s.files.map((f) => `${f.size}/${f.name}`).sort().join("|");
  return (empty(now) && empty(before)) || (now.status === before.status && now.modified === before.modified && list(now) === list(before));
}

export async function submit(session: Session, id: string, body: z.output<typeof SubmitBody>): Promise<SubmitResult> {
  const receipt = openReceipt(body.receipt, session.userId, id);
  if (!receipt) throw receiptExpired();
  const h = await load(session, id);
  // Everything again: hours may have passed since the popup opened.
  const { view, ready } = await check(h);
  if (!ready) throw new AppError("conflict", "Can't be handed in here", { reason: view.reason });
  const { moodle, assign, submission: before } = ready;
  if (receipt.f.length > assign.maxFiles || receipt.f.some(([name, size]) => !typeAllowed(name, view.extensions) || (assign.maxBytes > 0 && size > assign.maxBytes))) {
    throw new AppError("validation_failed", "Moodle doesn't take these files");
  }
  if (view.statement && !body.acceptStatement) throw new AppError("validation_failed", "The statement must be accepted");
  const result = (state: SubmitResult["state"], at: string | null = null): SubmitResult => {
    logger.info("moodle_homework.submit", { state, files: receipt.f.length });
    return { state, at, url: view.url };
  };

  // From here on, nothing is ever sent twice: whatever goes wrong, Moodle is only asked what it has.
  let saved: "yes" | "no" | "unknown" = "yes";
  let handedIn: "yes" | "no" | "unknown" = "yes";
  try {
    await saveSubmission(moodle, assign.id, receipt.i);
  } catch (e) {
    saved = verdict(e);
  }
  if (assign.drafts) {
    if (saved !== "yes") handedIn = "no";
    else {
      try {
        await finalizeSubmission(moodle, assign.id, body.acceptStatement);
      } catch (e) {
        handedIn = verdict(e);
      }
    }
  }

  const after = await readSubmission(moodle, assign.id).catch(() => null);
  // Moodle can say no after it already saved (a later step of its own failed): "nothing changed" is said only when it's so.
  if (saved === "no" && after && unchanged(after, before)) return result("refused");
  if (!after || !sameFiles(receipt, after, before)) return result("unconfirmed");
  if (after.status !== "submitted") return result(after.status === "draft" && handedIn !== "unknown" ? "draft" : "unconfirmed");

  await recordSubmitted(session, id, h.eventId, moodle);
  track(session, "moodle_submitted", { files: receipt.f.length });
  return result("done", iso(after.modified) ?? new Date().toISOString());
}

/** An answer from Moodle that says no, or no clear answer at all. */
function verdict(e: unknown): "no" | "unknown" {
  if (!(e instanceof FeedFetchError)) throw e;
  logger.warn("moodle_homework.write_failed", { class: e.errorClass, message: e.message });
  return e.code !== undefined ? "no" : "unknown";
}

/** Moodle has it. If our own status can't be updated now, the regular check does it later. */
async function recordSubmitted(session: Session, id: string, eventId: string, moodle: StudentMoodle): Promise<void> {
  try {
    await markSubmitted(moodle.feedId, eventId);
    // A status the student set by hand isn't changed by the regular check. They just handed it in.
    const item = await getItem(session, { kind: "assignment", id });
    if (item.status !== "submitted") await patchState(session, { kind: "assignment", id }, { status: "submitted" }, null);
  } catch (e) {
    logger.warn("moodle_homework.status_failed", { message: e instanceof Error ? e.message : String(e) });
  }
}

// --- the assignment's files ---------------------------------------------------------------------------

/** Names a file without its address: the browser never sends one. Bound to the student. */
const fileKey = (userId: string, f: FoundFile) => signFor("moodle-file", `${userId}|${f.item}|${new URL(f.url).pathname}`).slice(0, 32);

const StoredFiles = z.array(z.object({ item: z.number(), name: z.string(), size: z.number(), url: z.url(), origin: z.enum(FILE_ORIGINS) }));

/** The list the last sync saved, if any. */
async function savedFiles(session: Session, id: string): Promise<FoundFiles | null> {
  const { data, error } = await session.db.from("assignment_files").select("course_url, files").eq("user_id", session.userId).eq("assignment_id", id).maybeSingle();
  if (error) throw fromDbError(error, "Files");
  const files = StoredFiles.safeParse(data?.files);
  return data && files.success ? { courseUrl: data.course_url, files: files.data } : null;
}

/** Looks on Moodle now, and saves what it finds. */
async function lookUp(session: Session, id: string, h: Homework): Promise<FoundFiles | null> {
  return h.moodle ? ((await findFiles(h.moodle, h.moodle.feedId, session.userId, [{ id, eventId: h.eventId }])).get(id) ?? null) : null;
}

async function readChoice(session: Session, id: string): Promise<number[] | null> {
  const { data, error } = await session.db.from("assignment_file_choices").select("module_ids").eq("user_id", session.userId).eq("assignment_id", id).maybeSingle();
  if (error) throw fromDbError(error, "Choice");
  return data?.module_ids ?? null;
}

/** Everything on the course page a student can choose from. */
async function choices(h: Homework): Promise<AssignmentFiles["items"]> {
  const activity = h.moodle && (await findActivity(h.moodle, h.eventId));
  if (!activity) return [];
  return (await courseItems(h.moodle!, activity.courseId))
    .filter((i) => i.visible && FILE_MODULES.has(i.module))
    .map((i) => ({ id: i.id, name: i.name, section: i.section, folder: i.module === "folder" }));
}

const none: AssignmentFiles = { available: false, files: [], courseUrl: null, chosen: null, items: [] };
/** No course page: Moodle no longer has the assignment. */
const toView = (session: Session, found: FoundFiles, chosen: number[] | null): AssignmentFiles =>
  found.courseUrl === ""
    ? none
    : { available: true, files: found.files.map((f) => ({ key: fileKey(session.userId, f), name: f.name, size: f.size, origin: f.origin })), courseUrl: found.courseUrl, chosen, items: [] };

/** Every saved list of this semester, without asking Moodle. */
export async function allFiles(session: Session): Promise<SavedFiles> {
  const feed = await moodleFeed(session.userId);
  if (!feed) return { files: {}, missing: [] };
  const [lists, picks, missing] = await Promise.all([
    session.db.from("assignment_files").select("assignment_id, course_url, files").eq("user_id", session.userId).eq("feed_id", feed.id),
    session.db.from("assignment_file_choices").select("assignment_id, module_ids").eq("user_id", session.userId),
    missingFiles(feed),
  ]);
  if (lists.error) throw fromDbError(lists.error, "Files");
  if (picks.error) throw fromDbError(picks.error, "Choice");
  const chosen = new Map(picks.data.map((p) => [p.assignment_id, p.module_ids]));
  const files: SavedFiles["files"] = {};
  for (const row of lists.data) {
    const list = StoredFiles.safeParse(row.files);
    if (list.success) files[row.assignment_id] = toView(session, { courseUrl: row.course_url, files: list.data }, chosen.get(row.assignment_id) ?? null);
  }
  return { files, missing };
}

/** Looks up, in one go, the homework that has no list yet. */
export async function fillFiles(session: Session): Promise<SavedFiles> {
  const feed = await moodleFeed(session.userId);
  const moodle = feed && (await wsContext(session.userId, feed.semester));
  try {
    if (moodle) await syncFiles(moodle, feed, "missing");
  } catch (e) {
    return unreachable(e);
  }
  return allFiles(session);
}

/** From the last sync. Moodle is asked only when there is nothing saved yet, or for the list to choose from. */
export async function getFiles(session: Session, id: string, all: boolean): Promise<AssignmentFiles> {
  const [h, saved, chosen] = await Promise.all([load(session, id), savedFiles(session, id), readChoice(session, id)]);
  try {
    const found = saved ?? (await lookUp(session, id, h));
    return found ? { ...toView(session, found, chosen), items: all ? await choices(h) : [] } : none;
  } catch (e) {
    if (isSignedOut(e)) return none;
    return unreachable(e);
  }
}

/** Remembers which files belong to an assignment, for this student only. We keep Moodle's item numbers. */
export async function chooseFiles(session: Session, id: string, { moduleIds }: ChooseFiles): Promise<void> {
  const h = await load(session, id);
  if (!h.moodle) throw new AppError("conflict", "Moodle isn't connected");
  try {
    if (moduleIds?.length) {
      const real = new Set((await choices(h)).map((i) => i.id));
      if (!moduleIds.every((m) => real.has(m))) throw new AppError("validation_failed", "Not in this course");
    }
    const table = session.db.from("assignment_file_choices");
    const { error } =
      moduleIds === null
        ? await table.delete().eq("user_id", session.userId).eq("assignment_id", id)
        : await table.upsert({ user_id: session.userId, assignment_id: id, module_ids: moduleIds, updated_at: new Date().toISOString() }, { onConflict: "user_id,assignment_id" });
    if (error) throw fromDbError(error, "Choice");
    await lookUp(session, id, h);
  } catch (e) {
    return unreachable(e);
  }
}

export interface OpenedFile {
  name: string;
  pdf: boolean;
  body: ReadableStream<Uint8Array>;
}

/** The file, or the Moodle page to open instead when it can't be read. */
export async function openFile(session: Session, id: string, key: string): Promise<OpenedFile | { fallback: string | null }> {
  const [h, saved] = await Promise.all([load(session, id), savedFiles(session, id)]);
  const page = moodleActivityUrl(h.url, h.moodle?.wwwroot ?? "https://moodle.technion.ac.il") ?? (saved?.courseUrl || null);
  if (!h.moodle) return { fallback: page };
  const moodle = h.moodle;
  const read = async (list: FoundFiles | null): Promise<OpenedFile | null> => {
    const file = list?.files.find((f) => fileKey(session.userId, f) === key);
    if (!file) return null;
    const { type, body } = await downloadFromMoodle(moodle.wwwroot, moodle.token, new URL(file.url), moodle);
    // Moodle reports a problem as JSON with status 200.
    if (type.includes("json") && !/\.json$/i.test(file.name)) {
      await body.cancel();
      return null;
    }
    return { name: file.name, ...(await sniffPdf(body)) };
  };
  try {
    const opened = await read(saved).catch((e: unknown) => {
      if (e instanceof FeedFetchError && e.errorClass === "upstream") return null;
      throw e;
    });
    // Not there any more: the course may have replaced it since the last sync.
    return opened ?? (await read(await lookUp(session, id, h))) ?? { fallback: page };
  } catch (e) {
    if (!(e instanceof FeedFetchError)) throw e;
    logger.warn("moodle_homework.file_failed", { class: e.errorClass, message: e.message });
    return { fallback: page };
  }
}

/** Whether it really is a PDF, from its first bytes. They are put back in front of the rest. */
export async function sniffPdf(body: ReadableStream<Uint8Array>): Promise<{ pdf: boolean; body: ReadableStream<Uint8Array> }> {
  const reader = body.getReader();
  const start: Uint8Array[] = [];
  let have = 0;
  while (have < 5) {
    const { done, value } = await reader.read();
    if (done) break;
    start.push(value);
    have += value.byteLength;
  }
  const pdf = Buffer.concat(start).subarray(0, 5).toString("latin1") === "%PDF-";
  return {
    pdf,
    body: new ReadableStream<Uint8Array>({
      async pull(c) {
        const first = start.shift();
        if (first) return c.enqueue(first);
        const { done, value } = await reader.read();
        if (done) c.close();
        else c.enqueue(value);
      },
      cancel: (reason) => reader.cancel(reason),
    }),
  };
}
