/**
 * The background WebWork sync (pure, unit-tested): every 30 minutes the service worker asks
 * the app which LTI tools to open, walks them with the student's own session, and posts the
 * sets back, the same three steps the page runs (lib/extension/webwork-sync.ts in the app).
 */
import type { WebworkCourseOut } from "./webwork";

/** The app's background alarm. */
export const SYNC_ALARM = "ww-sync";
export const SYNC_PERIOD_MIN = 30;
/** No walk within 10 minutes of the last one, whoever started it (alarm, page or button). */
export const MIN_GAP_MS = 10 * 60 * 1000;
/** A walk that started longer ago than this is treated as dead (the worker was stopped). */
export const RUNNING_TTL_MS = 10 * 60 * 1000;

/** The CSRF header the app requires on mutations (shared/contracts/common.ts). */
export const CSRF_HEADERS = { "x-cfpp": "1" } as const;

export interface SyncConfig {
  semester: string;
  /** The app origin that sent the config (already checked against the allowed origins). */
  origin: string;
  /** The student connected Gradescope: without it, gradescope.com is never opened on a schedule. */
  gradescope: boolean;
}

export function parseConfig(raw: unknown, allowedOrigins: ReadonlySet<string>): SyncConfig | null {
  if (!raw || typeof raw !== "object") return null;
  const c = raw as Record<string, unknown>;
  if (typeof c.semester !== "string" || !/^\d{4}0[1-3]$/.test(c.semester)) return null;
  if (typeof c.origin !== "string" || !allowedOrigins.has(c.origin)) return null;
  return { semester: c.semester, origin: c.origin, gradescope: c.gradescope === true };
}

export function shouldRun(now: number, lastWalkAt: number | null, runningSince: number | null, minGapMs = MIN_GAP_MS): boolean {
  if (runningSince !== null && now - runningSince < RUNNING_TTL_MS) return false;
  return lastWalkAt === null || now - lastWalkAt >= minGapMs;
}

/** The `data` of the app's `{ data, meta }` envelope, or null for an error envelope. */
export function readData(json: unknown): unknown {
  if (!json || typeof json !== "object" || !("data" in json)) return null;
  return (json as { data: unknown }).data;
}

/** The tools answer (`WebworkToolsSchema`): null when Moodle isn't connected. */
export function readTools(data: unknown): unknown[] | null {
  if (!data || typeof data !== "object") return null;
  const d = data as { connected?: unknown; tools?: unknown };
  if (d.connected !== true || !Array.isArray(d.tools)) return null;
  return d.tools.filter((t) => t && typeof t === "object" && typeof (t as { courseNumber?: unknown }).courseNumber === "string");
}

/** The import body, capped like the page's sync. Null when there is nothing to send. */
export function buildImportBody(semester: string, courses: readonly WebworkCourseOut[]): { semester: string; courses: WebworkCourseOut[] } | null {
  const usable = courses
    .filter((c) => /^\d{6}$/.test(c.courseNumber) && c.sets.length > 0)
    .map((c) => ({ ...c, courseName: c.courseName.slice(0, 200), sets: c.sets.slice(0, 200) }));
  return usable.length ? { semester, courses: usable } : null;
}
