/**
 * WebWork through the student's own browser (pure, unit-tested; the service worker has no DOM).
 *
 * Moodle's /mod/lti/launch.php?id=… answers with a form that posts the signed LTI launch to
 * WebWork; WebWork then shows the course's set list (`#set-list-container`, dates like
 * `22.12.2026 @ 23:59`). Until a real page confirms the layout, set parsing is deliberately
 * lenient: each link in the container is a set, and the dates after it are its open/due times.
 */
import { FIXTURE_ORIGIN } from "./config";

export interface WebworkToolIn {
  launchUrl: string;
  courseNumber: string;
  courseName: string;
}

export interface WebworkSetOut {
  name: string;
  /** Israel wall-clock time, "2026-12-22T23:59". */
  opensLocal: string | null;
  dueLocal: string;
  /** The score on WebWork's Grades page, 0-100, or null when it couldn't be read. */
  progress: number | null;
}

export interface WebworkCourseOut {
  courseNumber: string;
  courseName: string;
  sets: WebworkSetOut[];
}

export const MAX_TOOLS = 12;
const MOODLE_HOST_RE = /^moodle\d{2}\.technion\.ac\.il$/i;
const TECHNION_RE = /(^|\.)technion\.ac\.il$/i;

/** The tools to open: Moodle LTI launch links with a 6-digit course number, at most 12. */
export function parseTools(raw: unknown, opts: { allowFixture: boolean }): WebworkToolIn[] | null {
  if (!Array.isArray(raw) || raw.length > 50) return null;
  const out: WebworkToolIn[] = [];
  for (const t of raw as Array<Record<string, unknown>>) {
    if (!t || typeof t.launchUrl !== "string" || typeof t.courseNumber !== "string" || !/^\d{6}$/.test(t.courseNumber)) continue;
    let u: URL;
    try {
      u = new URL(t.launchUrl);
    } catch {
      continue;
    }
    const real = u.protocol === "https:" && !u.port && MOODLE_HOST_RE.test(u.hostname);
    const fixture = opts.allowFixture && u.origin === FIXTURE_ORIGIN;
    if ((!real && !fixture) || u.pathname !== "/mod/lti/launch.php" || !/^\d+$/.test(u.searchParams.get("id") ?? "")) continue;
    out.push({ launchUrl: u.toString(), courseNumber: t.courseNumber, courseName: typeof t.courseName === "string" ? t.courseName.slice(0, 200) : "" });
    if (out.length >= MAX_TOOLS) break;
  }
  return out;
}

/** Hosts the WebWork walk may visit: Technion only (and the fixture in development). */
export function hostAllowed(url: URL, opts: { allowFixture: boolean }): boolean {
  if (url.protocol === "https:" && TECHNION_RE.test(url.hostname)) return true;
  return opts.allowFixture && url.origin === FIXTURE_ORIGIN;
}

const decode = (s: string) =>
  s
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)));

const stripTags = (html: string) =>
  decode(html.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ")
    .trim();

/** An auto-submitting form (the LTI launch): its action, method and fields. */
export function autoForm(html: string, base: URL): { action: URL; method: "GET" | "POST"; fields: Array<[string, string]> } | null {
  const form = /<form\b([^>]*)>([\s\S]*?)<\/form>/i.exec(html);
  if (!form) return null;
  const attrs = form[1] ?? "";
  const action = /action\s*=\s*["']([^"']+)["']/i.exec(attrs)?.[1];
  if (!action) return null;
  const method = /method\s*=\s*["']?get/i.test(attrs) ? "GET" : "POST";
  const fields: Array<[string, string]> = [];
  for (const m of (form[2] ?? "").matchAll(/<input\b[^>]*>/gi)) {
    const tag = m[0];
    const name = /name\s*=\s*["']([^"']*)["']/i.exec(tag)?.[1];
    if (!name || /type\s*=\s*["']?submit/i.test(tag)) continue;
    fields.push([decode(name), decode(/value\s*=\s*["']([^"']*)["']/i.exec(tag)?.[1] ?? "")]);
  }
  try {
    return { action: new URL(decode(action), base), method, fields };
  } catch {
    return null;
  }
}

/** The set-list fragment of a WebWork page, or null when the page has none. */
export function setListFragment(html: string): string | null {
  const i = html.search(/id\s*=\s*["']set-list-container["']/i);
  if (i < 0) return null;
  const start = html.lastIndexOf("<", i);
  return html.slice(start, start + 200_000);
}

const DATE_RE = /(\d{1,2})[./](\d{1,2})[./](\d{4})\s*(?:@|at|ב-?|,)?\s*(\d{1,2}):(\d{2})\s*(am|pm)?/gi;
const OPEN_WORD = /open|נפתח|פתיחה/i;
const DUE_WORD = /due|close|נסגר|הגשה|סגירה/i;

function toLocal(d: string, m: string, y: string, h: string, mi: string, ampm?: string): string | null {
  let hour = Number(h);
  if (ampm) hour = (hour % 12) + (/pm/i.test(ampm) ? 12 : 0);
  const day = Number(d);
  const month = Number(m);
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || Number(mi) > 59) return null;
  const p = (n: number) => String(n).padStart(2, "0");
  return `${y}-${p(month)}-${p(day)}T${p(hour)}:${mi}`;
}

/** The sets in a set-list fragment: each link is a set; the dates after it are its open/due times. */
export function parseSets(fragment: string): WebworkSetOut[] {
  const sets: WebworkSetOut[] = [];
  const seen = new Set<string>();
  const anchors = [...fragment.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/gi)];
  anchors.forEach((a, i) => {
    const name = stripTags(a[1] ?? "").slice(0, 200);
    if (!name || seen.has(name)) return;
    const end = anchors[i + 1]?.index ?? fragment.length;
    const after = stripTags(fragment.slice((a.index ?? 0) + a[0].length, end));
    const dates = [...after.matchAll(DATE_RE)].map((m) => ({ at: m.index ?? 0, local: toLocal(m[1]!, m[2]!, m[3]!, m[4]!, m[5]!, m[6]) })).filter((d) => d.local);
    if (dates.length === 0) return;
    const labelBefore = (at: number) => after.slice(Math.max(0, at - 40), at);
    const due = dates.find((d) => DUE_WORD.test(labelBefore(d.at))) ?? dates[dates.length - 1]!;
    const open = dates.find((d) => d !== due && OPEN_WORD.test(labelBefore(d.at))) ?? (dates.length > 1 && dates[0] !== due ? dates[0] : undefined);
    seen.add(name);
    sets.push({ name, opensLocal: open?.local ?? null, dueLocal: due.local!, progress: null });
  });
  return sets;
}

/** A set name as both WebWork pages show it: case, underscores and spacing don't matter. */
export function normSetName(s: string): string {
  return s.toLowerCase().replace(/_/g, " ").replace(/\s+/g, " ").trim();
}

const COURSE_PATH_RE = /^(\/webwork2\/[^/]+\/)/;
const KEEP_PARAMS = ["user", "key", "effectiveUser"];

/**
 * The course's Grades page: WebWork's own nav link when the page has one (it carries any
 * session params), else /webwork2/<course>/grades/ next to the set list. Null off a course.
 */
export function gradesUrl(html: string, landed: URL): URL | null {
  for (const m of html.matchAll(/<a\b[^>]*\bhref\s*=\s*["']([^"']+)["']/gi)) {
    let u: URL;
    try {
      u = new URL(decode(m[1]!), landed);
    } catch {
      continue;
    }
    if (/\/webwork2\/[^/]+\/grades\/?$/.test(u.pathname)) return u;
  }
  const course = COURSE_PATH_RE.exec(landed.pathname)?.[1];
  if (!course) return null;
  const u = new URL(`${course}grades/`, landed.origin);
  for (const k of KEEP_PARAMS) {
    const v = landed.searchParams.get(k);
    if (v !== null) u.searchParams.set(k, v);
  }
  return u;
}

const clampPct = (n: number) => Math.min(100, Math.max(0, Math.round(n)));
const NUM_RE = /^\d+(?:\.\d+)?$/;
const PCT_RE = /^(\d+(?:\.\d+)?)\s*%$/;

/**
 * The score of each set on WebWork's Grades page, by normalized set name. Lenient until a
 * real page confirms the layout: per table row, the first cell is the set; a "NN%" cell is
 * its score, else the first two numbers after it are score and out-of.
 */
export function parseGrades(html: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const row of html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells = [...row[1]!.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((c) => stripTags(c[1] ?? ""));
    const name = cells[0] ? normSetName(cells[0]) : "";
    if (!name || out.has(name)) continue;
    const rest = cells.slice(1);
    const pct = rest.map((c) => PCT_RE.exec(c)).find(Boolean);
    if (pct) {
      out.set(name, clampPct(Number(pct[1])));
      continue;
    }
    const nums = rest.filter((c) => NUM_RE.test(c)).map(Number);
    if (nums.length >= 2 && nums[1]! > 0) out.set(name, clampPct((nums[0]! / nums[1]!) * 100));
  }
  return out;
}
