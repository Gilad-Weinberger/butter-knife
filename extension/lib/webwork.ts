/**
 * WebWork through the student's own browser (pure, unit-tested; the service worker has no DOM).
 *
 * Moodle's /mod/lti/launch.php?id=… answers with a form that posts the signed LTI launch to
 * WebWork; WebWork 2.21 then shows the course's set list (`#set-list-container`): one
 * `<li data-set-status="open|not-open|past-due|…">` per set, with a link to the set's page and
 * a line such as "Open. Due 24.12.2026 @ 23:59." Each set's page has a problem table (attempts,
 * attempts left, weight, status %) that gives the student's progress and success rate.
 * Pages without the `<li>` markup fall back to a lenient read: each link is a set, and the
 * dates after it are its open/due times.
 */
import { FIXTURE_ORIGIN } from "./config";
import { decode, stripTags } from "./html";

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
  /** Share of the set's problems (by weight) the student has attempted, 0-100, or null when unread. */
  progress: number | null;
  /** The student's score on the set (weighted average of the problems' status %), 0-100, or null. */
  successRate: number | null;
  /** The set's own page, read for progress and success rate. Never sent to the app. */
  url?: string;
}

export interface WebworkCourseOut {
  courseNumber: string;
  courseName: string;
  /** The Moodle LTI launch the sets were read from: the app links each set there. */
  launchUrl?: string;
  sets: WebworkSetOut[];
}

export const MAX_TOOLS = 12;
const MOODLE_HOST_RE = /^moodle\d{2}\.technion\.ac\.il$/i;
const TECHNION_RE = /(^|\.)technion\.ac\.il$/i;

/** A Moodle LTI launch link (or, when allowed, the fixture's), or null. */
export function parseLtiLaunch(raw: string, opts: { allowFixture: boolean }): URL | null {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  const real = u.protocol === "https:" && !u.port && MOODLE_HOST_RE.test(u.hostname);
  const fixture = opts.allowFixture && u.origin === FIXTURE_ORIGIN;
  return (real || fixture) && u.pathname === "/mod/lti/launch.php" && /^\d+$/.test(u.searchParams.get("id") ?? "") ? u : null;
}

/** The tools to open: Moodle LTI launch links with a 6-digit course number, at most 12. */
export function parseTools(raw: unknown, opts: { allowFixture: boolean }): WebworkToolIn[] | null {
  if (!Array.isArray(raw) || raw.length > 50) return null;
  const out: WebworkToolIn[] = [];
  for (const t of raw as Array<Record<string, unknown>>) {
    if (!t || typeof t.launchUrl !== "string" || typeof t.courseNumber !== "string" || !/^\d{6}$/.test(t.courseNumber)) continue;
    const u = parseLtiLaunch(t.launchUrl, opts);
    if (!u) continue;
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
const OPEN_WORD = /open|נפתח|ייפתח|יפתח|פתיחה/i;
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

/** The sets in a set-list fragment. `base` resolves each set's page link. */
export function parseSets(fragment: string, base?: URL): WebworkSetOut[] {
  if (/data-set-status\s*=/i.test(fragment)) return parseSetItems(fragment, base);
  return parseSetsLenient(fragment);
}

/**
 * WebWork 2.21's list: one `<li data-set-status>` per set. A set that hasn't opened yet shows
 * only its open time, so it is left out until it opens (its due date is unknown, and the app
 * hides unopened sets anyway). A closed set shows no date ("Answers available") and is left out too.
 */
function parseSetItems(fragment: string, base?: URL): WebworkSetOut[] {
  const sets: WebworkSetOut[] = [];
  const seen = new Set<string>();
  const items = [...fragment.matchAll(/<li\b([^>]*\bdata-set-status\s*=\s*["']([^"']*)["'][^>]*)>([\s\S]*?)<\/li>\s*(?=<li\b[^>]*data-set-status|<\/ol>|<\/ul>|$)/gi)];
  for (const m of items) {
    const status = (m[2] ?? "").toLowerCase();
    const body = m[3] ?? "";
    if (status === "not-open") continue;
    const a = /<a\b([^>]*)>([\s\S]*?)<\/a>/i.exec(body);
    if (!a) continue;
    const name = stripTags(a[2] ?? "").slice(0, 200);
    if (!name || seen.has(name)) continue;
    const text = stripTags(body.slice((a.index ?? 0) + a[0].length));
    const dates = [...text.matchAll(DATE_RE)].map((d) => ({ at: d.index ?? 0, local: toLocal(d[1]!, d[2]!, d[3]!, d[4]!, d[5]!, d[6]) })).filter((d) => d.local);
    if (dates.length === 0) continue;
    const labelBefore = (at: number) => text.slice(Math.max(0, at - 40), at);
    const due = dates.find((d) => DUE_WORD.test(labelBefore(d.at))) ?? dates[dates.length - 1]!;
    const open = dates.find((d) => d !== due && OPEN_WORD.test(labelBefore(d.at)));
    seen.add(name);
    sets.push({ name, opensLocal: open?.local ?? null, dueLocal: due.local!, progress: null, successRate: null, url: setUrl(a[1] ?? "", base) });
  }
  return sets;
}

/** The page of the set with this name (case and spacing ignored), or undefined. */
export function findSetUrl(sets: readonly WebworkSetOut[], name: string): string | undefined {
  const key = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
  return sets.find((s) => key(s.name) === key(name))?.url;
}

function setUrl(attrs: string, base?: URL): string | undefined {
  const href = /\bhref\s*=\s*["']([^"']+)["']/i.exec(attrs)?.[1];
  if (!href || !base) return undefined;
  try {
    return new URL(decode(href), base).toString();
  } catch {
    return undefined;
  }
}

/** Older or unknown layouts: each link is a set; the dates after it are its open/due times. */
function parseSetsLenient(fragment: string): WebworkSetOut[] {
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
    sets.push({ name, opensLocal: open?.local ?? null, dueLocal: due.local!, progress: null, successRate: null });
  });
  return sets;
}

const clampPct = (n: number) => Math.min(100, Math.max(0, Math.round(n)));
const INT_RE = /^\d+$/;
const NUM_RE = /^\d+(?:\.\d+)?$/;
const PCT_RE = /^(\d+(?:\.\d+)?)\s*%$/;

/**
 * A set's page (`table.problem_set_table`): one row per problem with attempts made, attempts
 * left, weight and status ("100%"). Progress is the weight of attempted problems, success rate
 * the weighted average status, both out of the set's total weight. Null without the table.
 */
export function parseSetPage(html: string): { progress: number; successRate: number } | null {
  const i = html.search(/class\s*=\s*["'][^"']*\bproblem_set_table\b/i);
  if (i < 0) return null;
  const table = html.slice(i, html.indexOf("</table>", i) + 8 || undefined);
  const body = /<tbody\b[^>]*>([\s\S]*?)<\/tbody>/i.exec(table)?.[1] ?? table;
  let total = 0;
  let attempted = 0;
  let score = 0;
  for (const row of body.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells = [...row[1]!.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map((c) => stripTags(c[1] ?? ""));
    if (cells.length < 3) continue;
    const attempts = INT_RE.test(cells[1] ?? "") ? Number(cells[1]) : null;
    const status = [...cells].reverse().map((c) => PCT_RE.exec(c)).find(Boolean);
    // Weight: the number cell just before the status; 1 when the table has none.
    const weightCell = cells.length >= 5 ? cells[cells.length - 2] : undefined;
    const weight = weightCell && NUM_RE.test(weightCell) ? Number(weightCell) : 1;
    if (attempts === null || weight <= 0) continue;
    total += weight;
    if (attempts > 0) attempted += weight;
    if (status) score += weight * Math.min(100, Number(status[1]));
  }
  if (total === 0) return null;
  return { progress: clampPct((attempted / total) * 100), successRate: clampPct(score / total) };
}
