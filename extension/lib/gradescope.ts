/**
 * Gradescope through the student's own browser (pure, unit-tested). Two of their own pages:
 * /account (their course list) and /courses/{id} (the assignment table). Only titles, dates
 * and submitted or not are read: scores are used to tell "submitted" and never kept.
 *
 * The markup these parsers expect comes from the open-source gradescopeapi project; the test
 * pages are stand-ins until they are checked against real ones.
 */
import { attr, stripTags } from "./html";

export const GRADESCOPE_ORIGIN = "https://www.gradescope.com";
/** Course pages per sync, and the pause between two: gentler than a person clicking through. */
export const MAX_COURSES = 12;
export const PAUSE_MS = 1000;
export const GS_ALARM = "gs-sync";
/** The alarm only checks; a sync runs when the last one is this old. */
export const GS_ALARM_MIN = 60;
export const GS_EVERY_MS = 6 * 3600_000;

export interface GsCourse {
  id: string;
  shortName: string;
  fullName: string;
  term: string | null;
}

export interface GsAssignment {
  id: string;
  title: string;
  opensAt: string | null;
  dueAt: string;
  submitted: boolean;
}

const ID_RE = /^\d{1,12}$/;

/** Course ids to read: digits only, at most 12. Null when the message is malformed. */
export function parseCourseIds(raw: unknown): string[] | null {
  if (!Array.isArray(raw) || raw.length > 200) return null;
  const ids = raw.filter((x): x is string => typeof x === "string" && ID_RE.test(x));
  if (ids.length !== raw.length) return null;
  return [...new Set(ids)].slice(0, MAX_COURSES);
}

/** Whether /account answered as itself: signed out it is a 401, or a redirect to a sign-in page. */
export function isAccountPage(status: number, landed: string, origin: string): boolean {
  if (status !== 200) return false;
  try {
    const u = new URL(landed);
    return u.origin === origin && /^\/account\/?$/.test(u.pathname);
  } catch {
    return false;
  }
}

/** The courses the student takes (not ones they teach), or null when the page isn't the course list. */
export function parseAccount(html: string): GsCourse[] | null {
  if (!/id\s*=\s*["']account-show["']|courseList/i.test(html)) return null;
  const out: GsCourse[] = [];
  const seen = new Set<string>();
  let term: string | null = null;
  let teaching = false;
  // In page order: section headings, term headings, course boxes.
  const re = /<h[12]\b[^>]*>([\s\S]*?)<\/h[12]>|<div\b[^>]*class\s*=\s*["'][^"']*\bcourseList--term\b[^"']*["'][^>]*>([\s\S]*?)<\/div>|<a\b([^>]*\bhref\s*=\s*["']\/courses\/\d+["'][^>]*)>([\s\S]*?)<\/a>/gi;
  for (const m of html.matchAll(re)) {
    if (m[1] !== undefined) {
      const heading = stripTags(m[1]);
      if (/instructor/i.test(heading)) teaching = true;
      else if (/student/i.test(heading)) teaching = false;
      if (/courses/i.test(heading)) term = null;
      continue;
    }
    if (m[2] !== undefined) {
      term = stripTags(m[2]).slice(0, 60) || null;
      continue;
    }
    const id = /\/courses\/(\d+)/.exec(attr(m[3] ?? "", "href") ?? "")?.[1];
    if (!id || !ID_RE.test(id) || teaching || seen.has(id)) continue;
    const box = m[4] ?? "";
    const shortName = classText(box, "courseBox--shortname").slice(0, 200);
    const fullName = classText(box, "courseBox--name").slice(0, 300);
    if (!shortName && !fullName) continue; // a plain link to a course, not its box
    seen.add(id);
    out.push({ id, shortName, fullName, term });
  }
  return out;
}

function classText(html: string, cls: string): string {
  const m = new RegExp(String.raw`<(\w+)\b[^>]*class\s*=\s*["'][^"']*(?<![\w-])${cls}(?![\w-])[^"']*["'][^>]*>([\s\S]*?)<\/\1>`, "i").exec(html);
  return m ? stripTags(m[2] ?? "") : "";
}

/** "2026-12-22 23:59:00 +0200" (or ISO) → an ISO instant. A time with no zone is refused rather than guessed. */
export function toInstant(raw: string | null): string | null {
  const m = /^\s*(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})(?::(\d{2})(?:\.\d+)?)?\s*(Z|UTC|[+-]\d{2}:?\d{2})\s*$/i.exec(raw ?? "");
  if (!m) return null;
  const zone = /^(z|utc)$/i.test(m[4]!) ? "Z" : m[4]!.replace(/^([+-]\d{2}):?(\d{2})$/, "$1:$2");
  const t = Date.parse(`${m[1]}T${m[2]}:${m[3] ?? "00"}${zone}`);
  return Number.isNaN(t) ? null : new Date(t).toISOString();
}

/** The assignments on a course page, or null when the page has no assignment table. */
export function parseCourse(html: string): GsAssignment[] | null {
  if (!/assignments-student-table|submissionTimeChart|js-submitAssignment/i.test(html)) return null;
  const out: GsAssignment[] = [];
  const seen = new Set<string>();
  for (const row of html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const body = row[1] ?? "";
    const cells = [...body.matchAll(/<(th|td)\b[^>]*>([\s\S]*?)<\/\1>/gi)].map((c) => c[2] ?? "");
    const head = cells[0];
    if (!head) continue;
    const href = [...head.matchAll(/<a\b[^>]*>/gi)].map((a) => /\/courses\/\d+\/assignments\/(\d+)(\/submissions\/)?/.exec(attr(a[0], "href") ?? "")).find(Boolean);
    const button = [...head.matchAll(/<button\b[^>]*>/gi)].map((b) => attr(b[0], "data-assignment-id")).find(Boolean);
    // Closed and never submitted: the row is plain text with no id, so there is nothing to tell it by.
    const id = href?.[1] ?? button ?? null;
    if (!id || !ID_RE.test(id) || seen.has(id)) continue;
    const title = stripTags(head).slice(0, 300);
    const times = [...body.matchAll(/<time\b[^>]*>|<\w+\b[^>]*submissionTimeChart--(?:releaseDate|dueDate)[^>]*>/gi)].map((t) => t[0]);
    const at = (cls: string) => toInstant(times.filter((t) => (attr(t, "class") ?? "").split(/\s+/).includes(cls)).map((t) => attr(t, "datetime")).find(Boolean) ?? null);
    // The first due date is the deadline; a second one is the late deadline.
    const dueAt = at("submissionTimeChart--dueDate");
    if (!title || !dueAt) continue;
    const status = stripTags(cells[1] ?? "");
    const submitted = !/no submission|not submitted/i.test(status) && (Boolean(href?.[2]) || /^submitted|\d\s*\/\s*\d/i.test(status));
    seen.add(id);
    out.push({ id, title, opensAt: at("submissionTimeChart--releaseDate"), dueAt, submitted });
  }
  return out.slice(0, 200);
}

/** The courses the app wants read (`GradescopeCoursesSchema`), or null when it isn't connected. */
export function readPlan(data: unknown): string[] | null {
  if (!data || typeof data !== "object") return null;
  const d = data as { connected?: unknown; read?: unknown };
  if (d.connected !== true || !Array.isArray(d.read)) return null;
  return parseCourseIds(d.read.map((r) => (r as { id?: unknown } | null)?.id));
}

/** The import body: only courses whose page could be read. Null when there is none. */
export function gradescopeImportBody(semester: string, courses: readonly GsCourse[], pages: ReadonlyArray<{ id: string; assignments: GsAssignment[] | null }>) {
  const byId = new Map(courses.map((c) => [c.id, c]));
  const usable = pages.flatMap((p) => {
    const c = byId.get(p.id);
    return c && p.assignments ? [{ ...c, assignments: p.assignments }] : [];
  });
  return usable.length ? { semester, courses: usable } : null;
}
