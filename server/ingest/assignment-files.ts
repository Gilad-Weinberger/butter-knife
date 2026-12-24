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
/** Older homework is looked up when it's opened. */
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

/** Looks the files up on Moodle and saves the lists. An assignment Moodle no longer has gets none. */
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
      const { error } = await db.from("assignment_files").upsert(
        rows.map((r) => ({ user_id: userId, assignment_id: r.id, feed_id: feedId, course_url: r.found.courseUrl, files: r.found.files as unknown as Json, fetched_at: new Date().toISOString() })),
        { onConflict: "user_id,assignment_id" },
      );
      if (error) logger.warn("moodle_files.save_failed", { code: error.code });
      for (const r of rows) out.set(r.id, r.found);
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

/** The part of a Moodle sync that looks for files: all current homework, or in the background only what is new or a few hours old. */
export async function syncFiles(ctx: WsContext, feed: { id: string; user_id: string; semester: string | null }, force: boolean): Promise<number> {
  if (!feed.semester) return 0;
  const db = adminDb();
  const { data: enrolled, error: e1 } = await db.from("enrollments").select("course_id").eq("user_id", feed.user_id);
  if (e1) throw new Error(`enrollments: ${e1.code}`);
  if (enrolled.length === 0) return 0;
  const since = new Date(Date.now() - PAST_DAYS * 86_400_000).toISOString();
  const { data: rows, error: e2 } = await db
    .from("assignments")
    .select("id, external_id")
    .eq("semester", feed.semester)
    .eq("source", "moodle")
    .is("removed_at", null)
    .in("course_id", enrolled.map((e) => e.course_id))
    .gte("due_at", since)
    .order("due_at")
    .limit(MAX_TARGETS);
  if (e2) throw new Error(`assignments: ${e2.code}`);
  let targets = rows.flatMap((r) => (r.external_id ? [{ id: r.id, eventId: r.external_id }] : []));
  if (!force && targets.length > 0) {
    const { data: have, error: e3 } = await db
      .from("assignment_files")
      .select("assignment_id")
      .eq("user_id", feed.user_id)
      .gte("fetched_at", new Date(Date.now() - FRESH_MS).toISOString());
    if (e3) throw new Error(`assignment_files: ${e3.code}`);
    const fresh = new Set(have.map((h) => h.assignment_id));
    targets = targets.filter((t) => !fresh.has(t.id));
  }
  return (await findFiles(ctx, feed.id, feed.user_id, targets, Date.now() + BUDGET_MS)).size;
}
