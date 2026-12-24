import "server-only";
import { z } from "zod";
import {
  UPLOAD_MAX_BYTES,
  type AssignmentFiles,
  type ChooseFiles,
  type MoodleHomework,
  type SubmitBody,
  type SubmitReason,
  type SubmitResult,
  type UploadReceipt,
} from "@/shared/contracts/moodle-homework";
import { allowedExtensions, typeAllowed, validFileName } from "@/shared/domain/file-types";
import { FILE_MODULES, matchFiles, type CourseItem } from "@/shared/domain/moodle-files";
import { moodleActivityUrl } from "@/shared/domain/moodle-status";
import { MOODLE_SUBMIT_ENABLED } from "@/shared/moodle-submit-switch";
import type { Session } from "../auth/session";
import { AppError, fromDbError, notFound } from "../http/errors";
import { seal, signFor, unseal } from "../http/seal";
import { FeedFetchError, downloadFromMoodle } from "../ingest/fetcher";
import { courseItems, findActivity, itemFiles, readAssign, readSubmission, type Activity, type Assign, type MoodleFile, type Submission } from "../ingest/moodle-homework";
import { finalizeSubmission, saveSubmission, uploadFile } from "../ingest/moodle-submit";
import { siteInfo } from "../ingest/moodle-ws";
import { markSubmitted, wsContext, type StudentMoodle } from "../ingest/ws-context";
import { track } from "../observability/analytics";
import { logger } from "../observability/logger";
import { getItem, patchState } from "./planning.service";

/**
 * An assignment's files, and handing it in, with the student's own Moodle key (docs/adr/0007).
 * Files only pass through: never stored, and their names never logged. The key never leaves the server.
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
const isDenied = (e: unknown) => e instanceof FeedFetchError && e.code !== undefined && e.code !== "invalidtoken" && e.code !== "usernotfullysetup" && e.code !== "invalidlogin";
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
  if (saved === "no") return result("refused");
  if (assign.drafts) {
    if (saved === "unknown") handedIn = "no";
    else {
      try {
        await finalizeSubmission(moodle, assign.id, body.acceptStatement);
      } catch (e) {
        handedIn = verdict(e);
      }
    }
  }

  const after = await readSubmission(moodle, assign.id).catch(() => null);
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

type Origin = AssignmentFiles["files"][number]["origin"];
type Located = MoodleFile & { key: string; origin: Origin; item: number };

/** Names a file without its address: the browser never sends one. Bound to the student. */
const fileKey = (userId: string, item: number, f: MoodleFile) => signFor("moodle-file", `${userId}|${item}|${new URL(f.url).pathname}`).slice(0, 32);

async function readChoice(session: Session, id: string): Promise<number[] | null> {
  const { data, error } = await session.db.from("assignment_file_choices").select("module_ids").eq("user_id", session.userId).eq("assignment_id", id).maybeSingle();
  if (error) throw fromDbError(error, "Choice");
  return data?.module_ids ?? null;
}

async function locate(session: Session, id: string, moodle: StudentMoodle, activity: Activity, wantItems: boolean) {
  const [choice, assign] = await Promise.all([readChoice(session, id), activity.module === "assign" ? readAssign(moodle, activity) : null]);
  const attached = assign?.attached ?? [];
  const needItems = wantItems || (choice === null ? attached.length === 0 : choice.length > 0);
  const items = needItems ? await courseItems(moodle, activity.courseId) : [];

  let origin: Origin = "found";
  let picked: CourseItem[] = [];
  const kept = choice === null ? null : items.filter((i) => choice.includes(i.id) && i.visible);
  if (kept && (kept.length > 0 || choice!.length === 0)) {
    origin = "chosen";
    picked = kept;
  } else if (attached.length === 0) {
    // No choice, or everything chosen is gone from the course.
    const self = items.find((i) => i.module === activity.module && i.instance === activity.instance);
    if (self) picked = matchFiles(self, items);
  }
  const inside = await Promise.all(picked.map(async (i) => (await itemFiles(moodle, activity.courseId, i.id)).map((f): Located => ({ ...f, item: i.id, origin, key: fileKey(session.userId, i.id, f) }))));
  const self = assign?.cmid ?? 0;
  const files: Located[] = [...attached.map((f): Located => ({ ...f, item: self, origin: "attached", key: fileKey(session.userId, self, f) })), ...inside.flat()];
  return { files, items, choice };
}

export async function getFiles(session: Session, id: string, all: boolean): Promise<AssignmentFiles> {
  const h = await load(session, id);
  const none: AssignmentFiles = { available: false, files: [], courseUrl: null, chosen: null, items: [] };
  if (!h.moodle) return none;
  try {
    const activity = await findActivity(h.moodle, h.eventId);
    if (!activity) return none;
    const { files, items, choice } = await locate(session, id, h.moodle, activity, all);
    return {
      available: true,
      files: files.map(({ key, name, size, origin }) => ({ key, name, size, origin })),
      courseUrl: new URL(`/course/view.php?id=${activity.courseId}`, h.moodle.wwwroot).toString(),
      chosen: choice,
      items: all ? items.filter((i) => i.visible && FILE_MODULES.has(i.module)).map((i) => ({ id: i.id, name: i.name, section: i.section, folder: i.module === "folder" })) : [],
    };
  } catch (e) {
    if (isSignedOut(e)) return none;
    return unreachable(e);
  }
}

/** Remembers which files belong to an assignment, for this student only. We keep Moodle's item numbers, nothing else. */
export async function chooseFiles(session: Session, id: string, { moduleIds }: ChooseFiles): Promise<void> {
  const h = await load(session, id);
  if (moduleIds === null) {
    const { error } = await session.db.from("assignment_file_choices").delete().eq("user_id", session.userId).eq("assignment_id", id);
    if (error) throw fromDbError(error, "Choice");
    return;
  }
  if (moduleIds.length > 0) {
    if (!h.moodle) throw new AppError("conflict", "Moodle isn't connected");
    try {
      const activity = await findActivity(h.moodle, h.eventId);
      if (!activity) throw notFound("Assignment");
      const real = new Set((await courseItems(h.moodle, activity.courseId)).filter((i) => i.visible && FILE_MODULES.has(i.module)).map((i) => i.id));
      if (!moduleIds.every((m) => real.has(m))) throw new AppError("validation_failed", "Not in this course");
    } catch (e) {
      return unreachable(e);
    }
  }
  const { error } = await session.db
    .from("assignment_file_choices")
    .upsert({ user_id: session.userId, assignment_id: id, module_ids: moduleIds, updated_at: new Date().toISOString() }, { onConflict: "user_id,assignment_id" });
  if (error) throw fromDbError(error, "Choice");
}

export interface OpenedFile {
  name: string;
  pdf: boolean;
  body: ReadableStream<Uint8Array>;
}

/** The file, or the Moodle page to open instead when it can't be read. */
export async function openFile(session: Session, id: string, key: string): Promise<OpenedFile | { fallback: string | null }> {
  const h = await load(session, id);
  let page = moodleActivityUrl(h.url, h.moodle?.wwwroot ?? "https://moodle.technion.ac.il");
  if (!h.moodle) return { fallback: page };
  try {
    const activity = await findActivity(h.moodle, h.eventId);
    if (!activity) return { fallback: page };
    page ??= new URL(`/course/view.php?id=${activity.courseId}`, h.moodle.wwwroot).toString();
    const file = (await locate(session, id, h.moodle, activity, false)).files.find((f) => f.key === key);
    if (!file) return { fallback: page };
    const { type, body } = await downloadFromMoodle(h.moodle.wwwroot, h.moodle.token, new URL(file.url), h.moodle);
    // Moodle reports a problem as JSON with status 200.
    if (type.includes("json") && !/\.json$/i.test(file.name)) {
      await body.cancel();
      return { fallback: page };
    }
    return { name: file.name, ...(await sniffPdf(body)) };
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
