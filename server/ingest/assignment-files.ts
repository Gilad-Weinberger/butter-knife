import "server-only";
import { matchFiles, type CourseItem } from "@/shared/domain/moodle-files";
import { adminDb } from "../db/admin";
import type { Json } from "../db/database.types";
import { logger } from "../observability/logger";
import { FeedFetchError } from "./fetcher";
import { courseItems, findActivities, itemFiles, readAssigns, type Activity, type Assign, type MoodleFile } from "./moodle-homework";
import type { WsContext } from "./moodle-ws";

/**
 * Finds each assignment's own files on Moodle and saves the list (never the files), so the popup shows
 * them at once. Runs with every Moodle sync, and for one assignment when its popup has no list yet.
 */

export type FileOrigin = "attached" | "found" | "chosen";
export interface FoundFile {
  item: number;
  name: string;
  size: number;
  url: string;
  origin: FileOrigin;
}
export interface FoundFiles {
  courseUrl: string;
  files: FoundFile[];
}
export interface FilesTarget {
  id: string;
  /** Moodle's calendar event. */
  eventId: string;
}

/** Between background checks of the same assignment. A first sync and a reload always look. */
const FRESH_MS = 6 * 3_600_000;
/** Older homework is looked up once, and not again. */
const PAST_DAYS = 14;
const MAX_TARGETS = 80;
const MAX_FILES = 50;
const PARALLEL = 4;
/** A slow Moodle doesn't hold up the sync: what is left waits for the next one. */
const BUDGET_MS = 25_000;

async function pool<T, R>(items: readonly T[], run: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array<R>(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(PARALLEL, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await run(items[i]!);
      }
    }),
  );
  return out;
}

/** The student's own pick wins, then attached files, then a likely match on the course page. Pure. */
export function pickItems(activity: Activity, attached: number, choice: readonly number[] | null, items: readonly CourseItem[]): { origin: FileOrigin; items: CourseItem[] } {
  const kept = items.filter((i) => i.visible && choice?.includes(i.id));
  if (choice && (choice.length === 0 || kept.length > 0)) return { origin: "chosen", items: kept };
  // No choice, or everything chosen is gone from the course.
  const self = items.find((i) => i.module === activity.module && i.instance === activity.instance);
  return { origin: "found", items: attached === 0 && self ? matchFiles(self, items) : [] };
}

/** Looks the files up on Moodle and saves the lists. An assignment Moodle no longer has gets an empty one, without a course page. */
export async function findFiles(ctx: WsContext, feedId: string, userId: string, targets: readonly FilesTarget[], deadline = Infinity): Promise<Map<string, FoundFiles>> {
  const out = new Map<string, FoundFiles>();
  if (targets.length === 0) return out;
  const db = adminDb();
  const [activities, choices] = await Promise.all([
    findActivities(ctx, targets.map((t) => t.eventId)),
    db.from("assignment_file_choices").select("assignment_id, module_ids").eq("user_id", userId).in("assignment_id", targets.map((t) => t.id)),
  ]);
  if (choices.error) throw new Error(`assignment_file_choices: ${choices.error.code}`);
  const chosen = new Map(choices.data.map((c) => [c.assignment_id, c.module_ids]));
  const known = targets.flatMap((t) => {
    const activity = activities.get(t.eventId);
    return activity ? [{ ...t, activity }] : [];
  });
  const save = async (rows: ReadonlyArray<{ id: string; found: FoundFiles }>) => {
    if (rows.length === 0) return;
    const { error } = await db.from("assignment_files").upsert(
      rows.map((r) => ({ user_id: userId, assignment_id: r.id, feed_id: feedId, course_url: r.found.courseUrl, files: r.found.files as unknown as Json, fetched_at: new Date().toISOString() })),
      { onConflict: "user_id,assignment_id" },
    );
    if (error) logger.warn("moodle_files.save_failed", { code: error.code });
    for (const r of rows) out.set(r.id, r.found);
  };
  await save(targets.filter((t) => !activities.has(t.eventId)).map((t) => ({ id: t.id, found: { courseUrl: "", files: [] } })));
  const homeworkCourses = [...new Set(known.filter((t) => t.activity.module === "assign").map((t) => t.activity.courseId))];
  const assigns: Map<number, Assign> = homeworkCourses.length ? await readAssigns(ctx, homeworkCourses) : new Map();

  const courses = [...new Set(known.map((t) => t.activity.courseId))];
  await pool(courses, async (courseId) => {
    if (Date.now() > deadline) return;
    try {
      const mine = known.filter((t) => t.activity.courseId === courseId);
      const attachedTo = (a: Activity) => (a.module === "assign" ? assigns.get(a.instance) : undefined);
      const needsPage = mine.some((t) => {
        const choice = chosen.get(t.id);
        return choice ? choice.length > 0 : !attachedTo(t.activity)?.attached.length;
      });
      const items = needsPage ? await courseItems(ctx, courseId) : [];
      const inside = new Map<number, Promise<MoodleFile[]>>(); // two assignments can share a file
      const rows: Array<{ id: string; found: FoundFiles }> = [];
      for (const t of mine) {
        const assign = attachedTo(t.activity);
        const attached = assign?.attached ?? [];
        const picked = pickItems(t.activity, attached.length, chosen.get(t.id) ?? null, items);
        const files: FoundFile[] = attached.map(({ name, size, url }) => ({ item: assign!.cmid, name, size, url, origin: "attached" }));
        for (const i of picked.items) {
          if (!inside.has(i.id)) inside.set(i.id, itemFiles(ctx, courseId, i.id));
          for (const { name, size, url } of await inside.get(i.id)!) files.push({ item: i.id, name, size, url, origin: picked.origin });
        }
        const usable = files.filter((f) => isMoodleFile(ctx.wwwroot, f.url)).slice(0, MAX_FILES);
        rows.push({ id: t.id, found: { courseUrl: new URL(`/course/view.php?id=${courseId}`, ctx.wwwroot).toString(), files: usable } });
      }
      await save(rows);
    } catch (e) {
      // One course that can't be read doesn't stop the others. For a single one, the caller has to know.
      if (!(e instanceof FeedFetchError) || courses.length === 1) throw e;
      logger.warn("moodle_files.course_failed", { class: e.errorClass, message: e.message });
    }
  });
  return out;
}

const isMoodleFile = (wwwroot: URL, url: string): boolean => {
  const u = URL.parse(url);
  return u !== null && u.origin === wwwroot.origin && u.pathname.startsWith("/webservice/pluginfile.php/");
};

/** The student's newest working Moodle connection. */
export async function moodleFeed(userId: string): Promise<{ id: string; user_id: string; semester: string } | null> {
  const { data, error } = await adminDb()
    .from("feeds")
    .select("id, user_id, semester")
    .eq("user_id", userId)
    .eq("kind", "moodle_ws")
    .in("status", ["ok", "degraded"])
    .not("semester", "is", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`feeds: ${error.code}`);
  return data?.semester ? { ...data, semester: data.semester } : null;
}

interface Target extends FilesTarget {
  due: number;
}
/** The student's Moodle homework of the semester, and when each one's files were last looked up. */
async function homework(feed: { user_id: string; semester: string }): Promise<{ targets: Target[]; seen: Map<string, number> }> {
  const db = adminDb();
  const [enrolled, have] = await Promise.all([
    db.from("enrollments").select("course_id").eq("user_id", feed.user_id),
    db.from("assignment_files").select("assignment_id, fetched_at").eq("user_id", feed.user_id),
  ]);
  if (enrolled.error) throw new Error(`enrollments: ${enrolled.error.code}`);
  if (have.error) throw new Error(`assignment_files: ${have.error.code}`);
  const seen = new Map(have.data.map((h) => [h.assignment_id, Date.parse(h.fetched_at)]));
  if (enrolled.data.length === 0) return { targets: [], seen };
  const { data: rows, error } = await db
    .from("assignments")
    .select("id, external_id, due_at")
    .eq("semester", feed.semester)
    .eq("source", "moodle")
    .is("removed_at", null)
    .in("course_id", enrolled.data.map((e) => e.course_id))
    .order("due_at", { ascending: false })
    .limit(300);
  if (error) throw new Error(`assignments: ${error.code}`);
  return { targets: rows.flatMap((r) => (r.external_id ? [{ id: r.id, eventId: r.external_id, due: r.due_at ? Date.parse(r.due_at) : 0 }] : [])), seen };
}

/** Which homework to look up now. Pure. "missing": never looked up; "stale": also what is current and a few hours old; "all": everything current. */
export function toLookUp(targets: readonly Target[], seen: ReadonlyMap<string, number>, mode: "missing" | "stale" | "all", now: number): Target[] {
  const due = targets.filter((t) => {
    const at = seen.get(t.id);
    if (at === undefined) return true;
    if (mode === "missing" || t.due < now - PAST_DAYS * 86_400_000) return false;
    return mode === "all" || at < now - FRESH_MS;
  });
  // What is due next comes first; what is over comes last.
  const rank = (t: Target) => (t.due >= now ? t.due - now : 1e15 + now - t.due);
  return due.sort((a, b) => rank(a) - rank(b)).slice(0, MAX_TARGETS);
}

/** Homework whose files were never looked up. */
export async function missingFiles(feed: { user_id: string; semester: string }): Promise<string[]> {
  const { targets, seen } = await homework(feed);
  return toLookUp(targets, seen, "missing", Date.now()).map((t) => t.id);
}

/** The part of a sync that looks for files. */
export async function syncFiles(ctx: WsContext, feed: { id: string; user_id: string; semester: string | null }, mode: "missing" | "stale" | "all"): Promise<number> {
  if (!feed.semester) return 0;
  const { targets, seen } = await homework({ user_id: feed.user_id, semester: feed.semester });
  return (await findFiles(ctx, feed.id, feed.user_id, toLookUp(targets, seen, mode, Date.now()), Date.now() + BUDGET_MS)).size;
}
