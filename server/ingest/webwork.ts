import "server-only";
import { TZDate } from "@date-fns/tz";
import { extractCourseNumber } from "@/shared/domain/course-number";
import type { Json } from "../db/database.types";
import type { WebworkImport, WebworkImportResult, WebworkTool, WebworkTools } from "@/shared/contracts/webwork";
import { adminDb } from "../db/admin";
import { isDev } from "../env";
import { AppError, fromDbError } from "../http/errors";
import { logger } from "../observability/logger";
import { getConfig } from "../services/config.service";
import type { AssignmentItem } from "./moodle";
import { parseWsSecret, siteInfo, wsCall, type WsContext } from "./moodle-ws";
import { enroll } from "./run";

/**
 * WebWork through the companion extension (docs/adr/0004, docs/ingestion.md "WebWork").
 * The server lists the student's LTI activities with their Moodle token; the extension opens
 * them in the student's own browser and reads the set lists; the page sends the sets back here.
 * Sets are stored on the student's `extension` feed, so the usual per-feed observation rules
 * apply (a course-wide deadline moves only when feeds agree, personal extensions stay personal).
 */

const MAX_TOOLS = 12;
const EXTENSION_FEED_SECRET = "companion-extension"; // not a secret: the feed is never fetched

/** The student's Moodle web-service context for a semester, or null without submitted tracking. */
async function wsContext(userId: string, semester: string): Promise<WsContext | null> {
  const db = adminDb();
  const { data: feed } = await db.from("feeds").select("id, status").eq("user_id", userId).eq("kind", "moodle_ws").eq("semester", semester).maybeSingle();
  if (!feed || feed.status === "broken" || feed.status === "expired") return null;
  const { data: secret } = await db.rpc("read_feed_secret", { p_feed_id: feed.id });
  if (!secret) return null;
  const { wwwroot, token } = parseWsSecret(secret);
  return { wwwroot, token, allowList: await getConfig<Record<string, string[]>>("allowed_hosts", {}), allowDevFixtures: isDev() };
}

export async function listWebworkTools(userId: string, semester: string): Promise<WebworkTools> {
  const ctx = await wsContext(userId, semester);
  if (!ctx) return { semester, connected: false, tools: [] };
  try {
    const { userid } = await siteInfo(ctx);
    const courses = await wsCall<Array<{ id: number; shortname?: string; fullname?: string }>>(ctx, "core_enrol_get_users_courses", { userid });
    const list = Array.isArray(courses) ? courses : [];
    if (list.length === 0) return { semester, connected: true, tools: [] };
    const { ltis = [] } = await wsCall<{ ltis?: Array<{ coursemodule?: number; course?: number; name?: string }> }>(ctx, "mod_lti_get_ltis_by_courses", {
      courseids: list.map((c) => c.id),
    });
    const byId = new Map(list.map((c) => [c.id, c]));
    // WebWork activities first (by name); the extension keeps only those that show a set list.
    const sorted = [...ltis].sort((a, b) => Number(/webwork/i.test(b.name ?? "")) - Number(/webwork/i.test(a.name ?? "")));
    const tools: WebworkTool[] = [];
    for (const l of sorted) {
      if (!l.coursemodule || !l.course) continue;
      const c = byId.get(l.course);
      const launch = new URL("/mod/lti/launch.php", ctx.wwwroot);
      launch.searchParams.set("id", String(l.coursemodule));
      tools.push({
        launchUrl: launch.toString(),
        courseNumber: extractCourseNumber(c?.shortname ?? null) ?? extractCourseNumber(c?.fullname ?? null),
        courseName: (c?.fullname ?? c?.shortname ?? "").slice(0, 200),
        name: (l.name ?? "").slice(0, 200),
      });
      if (tools.length >= MAX_TOOLS) break;
    }
    return { semester, connected: true, tools };
  } catch (e) {
    logger.warn("webwork.tools_failed", { message: e instanceof Error ? e.message : String(e) });
    throw new AppError("feed_unreachable", "We couldn't read your Moodle activities. Try again in a minute.");
  }
}

/** The student's `extension` feed for the semester, created on first use. */
async function extensionFeed(userId: string, semester: string): Promise<string> {
  const db = adminDb();
  const { data: existing, error } = await db.from("feeds").select("id").eq("user_id", userId).eq("kind", "extension").eq("semester", semester).maybeSingle();
  if (error) throw fromDbError(error, "Feed");
  if (existing) return existing.id;
  const { data, error: createErr } = await db.rpc("create_feed", {
    p_user_id: userId,
    p_kind: "extension",
    p_semester: semester,
    p_secret: EXTENSION_FEED_SECRET,
    p_display_mask: "WebWork · Chrome extension",
    p_host: "webwork.technion.ac.il",
  });
  if (createErr || !data) throw fromDbError(createErr, "Feed");
  return data;
}

/** "2026-12-22T23:59" in Israel time → an ISO instant. */
export function jerusalemToIso(local: string): string {
  const [d, t] = local.split("T") as [string, string];
  const [y, mo, da] = d.split("-").map(Number) as [number, number, number];
  const [h, mi] = t.split(":").map(Number) as [number, number];
  return new Date(new TZDate(y, mo - 1, da, h, mi, 0, "Asia/Jerusalem").getTime()).toISOString();
}

/** The WebWork id of a set: stable per course and set name. */
export function webworkExternalId(setName: string): string {
  return `ww:${setName.trim().toLowerCase().replace(/\s+/g, " ")}`.slice(0, 200);
}

/**
 * The set's link: the Moodle LTI launch it was read from (https://moodleNN.technion.ac.il/mod/lti/launch.php?id=…),
 * which opens WebWork signed in. WebWork's own set links carry a session key, so they never leave the extension.
 */
export function webworkLaunchUrl(raw: string | undefined, opts: { allowDevFixtures?: boolean } = {}): string | null {
  if (!raw) return null;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  const technion = u.protocol === "https:" && /^moodle\d{2}\.technion\.ac\.il$/i.test(u.hostname);
  const fixture = opts.allowDevFixtures === true && u.protocol === "http:" && u.hostname === "localhost";
  if (!technion && !fixture) return null;
  const id = u.searchParams.get("id");
  if (u.pathname !== "/mod/lti/launch.php" || !id || !/^\d+$/.test(id)) return null;
  return `${u.origin}/mod/lti/launch.php?id=${id}`;
}

export function toWebworkItems(body: WebworkImport, opts: { allowDevFixtures?: boolean } = {}): AssignmentItem[] {
  return body.courses.flatMap((c) => {
    const url = webworkLaunchUrl(c.launchUrl, opts);
    return c.sets.map((s) => ({
      course_number: c.courseNumber,
      course_name: c.courseName || c.courseNumber,
      source: "webwork" as const,
      external_id: webworkExternalId(s.name),
      title: s.name.slice(0, 300),
      description_html: null,
      description_hash: null,
      url,
      opens_at: s.opensLocal ? jerusalemToIso(s.opensLocal) : null,
      due_at: jerusalemToIso(s.dueLocal),
    }));
  });
}

/**
 * Sets sent without a link (an extension before 0.6.0) keep the link they already have, so an
 * older extension's background sync doesn't clear what the page's sync stored.
 */
async function keepKnownLinks(semester: string, items: AssignmentItem[]): Promise<void> {
  const missing = items.filter((i) => !i.url);
  if (missing.length === 0) return;
  const db = adminDb();
  const { data: courses } = await db
    .from("courses")
    .select("id, number")
    .eq("semester", semester)
    .in("number", [...new Set(missing.map((i) => i.course_number))]);
  if (!courses?.length) return;
  const numberOf = new Map(courses.map((c) => [c.id, c.number]));
  const { data: known } = await db
    .from("assignments")
    .select("course_id, external_id, url")
    .eq("semester", semester)
    .eq("source", "webwork")
    .in("course_id", [...numberOf.keys()])
    .in("external_id", [...new Set(missing.map((i) => i.external_id))])
    .not("url", "is", null);
  const urls = new Map((known ?? []).map((a) => [`${numberOf.get(a.course_id)}|${a.external_id}`, a.url]));
  for (const i of missing) i.url = urls.get(`${i.course_number}|${i.external_id}`) ?? null;
}

export async function importWebwork(userId: string, body: WebworkImport): Promise<WebworkImportResult> {
  const db = adminDb();
  const { data: sem } = await db.from("semesters").select("code").eq("code", body.semester).maybeSingle();
  if (!sem) throw new AppError("validation_failed", "Unknown semester");
  const feedId = await extensionFeed(userId, body.semester);
  const items = toWebworkItems(body, { allowDevFixtures: isDev() });
  await keepKnownLinks(body.semester, items);
  const { data, error } = await db.rpc("ingest_apply_assignments", { p_feed_id: feedId, p_items: items as unknown as Json });
  if (error) throw new Error(`ingest_apply_assignments: ${error.code} ${error.message}`);
  const numbers = [...new Set(body.courses.map((c) => c.courseNumber))];
  if (numbers.length) {
    const { data: courses } = await db.from("courses").select("id").eq("semester", body.semester).in("number", numbers);
    await enroll(userId, (courses ?? []).map((c) => c.id), "moodle");
  }
  // WebWork's own numbers for each set: progress (problems attempted) drives the student's status;
  // the success rate (their score) is shown next to it
  // (after enrolling: the function only touches courses the student is enrolled in).
  const progress = body.courses.flatMap((c) =>
    c.sets.flatMap((s) =>
      typeof s.progress === "number"
        ? [{ course_number: c.courseNumber, external_id: webworkExternalId(s.name), progress: s.progress, success_rate: s.successRate ?? null }]
        : [],
    ),
  );
  let progressStats: unknown = null;
  if (progress.length) {
    const res = await db.rpc("ingest_apply_webwork_progress", { p_feed_id: feedId, p_progress: progress as unknown as Json });
    if (res.error) throw new Error(`ingest_apply_webwork_progress: ${res.error.code} ${res.error.message}`);
    progressStats = res.data;
  }
  const now = new Date().toISOString();
  // Never polled by the server: the next import comes from the extension.
  await db
    .from("feeds")
    .update({ status: "ok", last_ok_at: now, last_polled_at: now, last_error_class: null, consecutive_failures: 0, next_poll_at: new Date(Date.now() + 30 * 86_400_000).toISOString() })
    .eq("id", feedId);
  logger.info("webwork.import_ok", { ...(data as Record<string, unknown>), sets: items.length, progress: progressStats });
  return { sets: items.length, courses: body.courses.filter((c) => c.sets.length > 0).length };
}
