/**
 * Moodle calendar export → assignment items (PRD FR-FEED-MOODLE).
 *
 * Moodle exports one VEVENT per calendar event. UIDs look like
 * "123456@moodle26.technion.ac.il"; the number is Moodle's event id. Activities
 * with an open date (quizzes, some assignments) export a second "opens" event,
 * which we pair with its due/close twin by course + title stem. The course
 * number comes from CATEGORIES (the course short name), else from SUMMARY.
 */
import { createHash } from "node:crypto";
import { extractCourseNumber } from "@/shared/domain/course-number";
import { dateOnlyDeadline, toJerusalemDate } from "@/shared/domain/time";
import type { IcsEvent } from "./ics";

export interface AssignmentItem {
  course_number: string;
  course_name: string;
  source: "moodle" | "webwork" | "grpp" | "gradescope";
  external_id: string;
  title: string;
  description_html: string | null;
  description_hash: string | null;
  url: string | null;
  opens_at: string | null;
  due_at: string;
}

export interface MoodleParseResult {
  items: AssignmentItem[];
  /** Events skipped because no course number could be found (user/site events). */
  skippedNoCourse: number;
  courses: Map<string, string>;
}

// Moodle's English and Hebrew event-name suffixes. Hebrew strings vary between
// Moodle versions, so these are deliberately loose.
const OPENS_RE = /\s*[(\-–:]?\s*(opens|is open|נפתח|נפתחת|פתיחה|תאריך פתיחה|מתחיל|זמין)\s*\)?\s*$/i;
const DUE_RE =
  /\s*[(\-–:]?\s*(is due|due|closes|should be completed|deadline|נסגר|נסגרת|סגירה|להגשה|תאריך הגשה|מועד הגשה|יש להגיש|הגשה)\s*\)?\s*$/i;
// Some Hebrew Moodle versions put "opens" in front: "נפתח ב תרגיל בית 8".
const OPENS_PREFIX_RE = /^\s*(?:נפתח|נפתחת|נפתחה|פתיחה)(?:\s+(?:ב|ל))?\s*[:\-–]?\s+/;
// ...and "due": "תאריך הגשה תרגיל בית 8", "יש להגיש את 'תרגיל 5'".
const DUE_PREFIX_RE = /^\s*(?:תאריך הגשה|מועד הגשה|יש להגיש(?:\s+את)?)\s*[:\-–]?\s+(?=\S)/;
const QUOTES_RE = /^["'“”«»]+|["'“”«»]+$/g;

export function titleStem(summary: string): { stem: string; kind: "opens" | "due" } {
  const s = summary.trim();
  if (OPENS_PREFIX_RE.test(s)) {
    const rest = s.replace(OPENS_PREFIX_RE, "");
    return { stem: rest.replace(OPENS_RE, "").replace(QUOTES_RE, "").trim() || rest, kind: "opens" };
  }
  if (DUE_PREFIX_RE.test(s)) {
    // The rest is the activity's own name: a "הגשה" at its end belongs to it.
    const rest = s.replace(DUE_PREFIX_RE, "");
    return { stem: rest.replace(QUOTES_RE, "").trim() || rest, kind: "due" };
  }
  if (OPENS_RE.test(s)) return { stem: s.replace(OPENS_RE, "").replace(QUOTES_RE, "").trim(), kind: "opens" };
  return { stem: s.replace(DUE_RE, "").replace(QUOTES_RE, "").trim() || s, kind: "due" };
}

// "(עד 31/12)", "עד ה-5.1.27", "until 31/12": a deadline written into the title.
const TITLE_DEADLINE_RE = /(?:^|[\s(\[\-–])(?:עד|until|due)\s*(?:ה|ל)?-?\s*(\d{1,2})[./](\d{1,2})(?:[./](\d{2}|\d{4}))?(?!\d)/i;

/**
 * A deadline written in an event title, as 23:59 Jerusalem that day. Without a
 * year it is the first such date on or after `opensAt`. Null when there is none.
 */
export function titleDeadline(title: string, opensAt: Date): Date | null {
  const m = TITLE_DEADLINE_RE.exec(title);
  if (!m) return null;
  const day = Number(m[1]);
  const month = Number(m[2]);
  if (month < 1 || month > 12 || day < 1) return null;
  const opensYear = Number(toJerusalemDate(opensAt).slice(0, 4));
  const explicit = m[3] ? (m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])) : null;
  const at = (year: number) => {
    if (day > new Date(Date.UTC(year, month, 0)).getUTCDate()) return null;
    return dateOnlyDeadline(`${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`);
  };
  if (explicit) return at(explicit);
  const same = at(opensYear);
  if (same && same.getTime() >= opensAt.getTime()) return same;
  return at(opensYear + 1);
}

function externalId(uid: string): string {
  const at = uid.indexOf("@");
  return (at > 0 ? uid.slice(0, at) : uid).slice(0, 200);
}

function courseName(categories: string[], number: string): string {
  const cat = categories.find((c) => c.includes(number)) ?? categories[0] ?? "";
  const name = cat
    .replace(/(?<!\d)\d{6,8}(?!\d)/g, "")
    .replace(/^[\s\-–:|.]+|[\s\-–:|.]+$/g, "")
    .trim();
  return name || number;
}

const ESC: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ESC[c]!);

/** Moodle's DESCRIPTION is plain text: escape it, keep paragraphs and line breaks, link bare URLs. */
export function descriptionToHtml(text: string | null): string | null {
  if (!text) return null;
  const trimmed = text.trim().slice(0, 20_000);
  if (!trimmed) return null;
  return trimmed
    .split(/\n{2,}/)
    .map((p) => {
      const html = escapeHtml(p).replace(/https?:\/\/[^\s<>"']+/g, (u) => `<a href="${u}" rel="noopener noreferrer nofollow" target="_blank">${u}</a>`);
      return `<p>${html.replace(/\n/g, "<br>")}</p>`;
    })
    .join("");
}

export function hashText(text: string | null): string | null {
  if (!text) return null;
  return createHash("sha256").update(text).digest("hex").slice(0, 32);
}

export function parseMoodleEvents(events: readonly IcsEvent[]): MoodleParseResult {
  const courses = new Map<string, string>();
  let skippedNoCourse = 0;

  type Tagged = { ev: IcsEvent; number: string; stem: string; kind: "opens" | "due" };
  const tagged: Tagged[] = [];
  for (const ev of events) {
    const number = extractCourseNumber(ev.categories.join(" ")) ?? extractCourseNumber(ev.summary);
    if (!number) {
      skippedNoCourse++;
      continue;
    }
    if (!courses.has(number)) courses.set(number, courseName(ev.categories, number));
    const { stem, kind } = titleStem(ev.summary);
    tagged.push({ ev, number, stem, kind });
  }

  const opens = new Map<string, Tagged>();
  for (const t of tagged) if (t.kind === "opens") opens.set(`${t.number}|${t.stem}`, t);

  const items: AssignmentItem[] = [];
  const seen = new Set<string>();
  for (const t of tagged) {
    if (t.kind !== "due") continue;
    const id = externalId(t.ev.uid);
    if (seen.has(id)) continue;
    seen.add(id);
    const twin = opens.get(`${t.number}|${t.stem}`);
    const opensAt = twin && twin.ev.start.getTime() < t.ev.start.getTime() ? twin.ev.start.toISOString() : null;
    items.push({
      course_number: t.number,
      course_name: courses.get(t.number) ?? t.number,
      source: /webwork/i.test(t.ev.summary) || /webwork/i.test(t.ev.description ?? "") ? "webwork" : "moodle",
      external_id: id,
      title: (t.stem || t.ev.summary).slice(0, 300),
      description_html: descriptionToHtml(t.ev.description),
      description_hash: hashText(t.ev.description),
      url: safeUrl(t.ev.url) ?? moodleEventUrl(t.ev.uid, t.ev.start),
      opens_at: opensAt,
      due_at: t.ev.start.toISOString(),
    });
  }

  // An "opens" event with no due twin, whose title states the deadline
  // ("נפתח ב תרגיל בית 8 (עד 31/12)"): the item opens at the event and is due then.
  const dueKeys = new Set(tagged.filter((t) => t.kind === "due").map((t) => `${t.number}|${t.stem}`));
  for (const t of tagged) {
    if (t.kind !== "opens" || dueKeys.has(`${t.number}|${t.stem}`)) continue;
    const due = titleDeadline(t.stem, t.ev.start);
    if (!due) continue;
    const id = externalId(t.ev.uid);
    if (seen.has(id)) continue;
    seen.add(id);
    items.push({
      course_number: t.number,
      course_name: courses.get(t.number) ?? t.number,
      source: /webwork/i.test(t.ev.summary) || /webwork/i.test(t.ev.description ?? "") ? "webwork" : "moodle",
      external_id: id,
      title: t.stem.slice(0, 300),
      description_html: descriptionToHtml(t.ev.description),
      description_hash: hashText(t.ev.description),
      url: safeUrl(t.ev.url) ?? moodleEventUrl(t.ev.uid, t.ev.start),
      opens_at: t.ev.start.toISOString(),
      due_at: due.toISOString(),
    });
  }
  return { items, skippedNoCourse, courses };
}

/**
 * Moodle's export has no URL, but the UID ("123456@moodle26.technion.ac.il") names the event and
 * its site: link to that site's calendar day view on the event's day, where the event's own
 * "go to activity" link is. Null for UIDs from anywhere but a Technion Moodle.
 */
export function moodleEventUrl(uid: string, at: Date): string | null {
  const m = /^(\d+)@(moodle\d*\.technion\.ac\.il)$/i.exec(uid.trim());
  if (!m) return null;
  return `https://${m[2]!.toLowerCase()}/calendar/view.php?view=day&time=${Math.floor(at.getTime() / 1000)}#event_${m[1]}`;
}

function safeUrl(url: string | null): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    return u.protocol === "https:" ? u.toString().slice(0, 1000) : null;
  } catch {
    return null;
  }
}
