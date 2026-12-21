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
import type { IcsEvent } from "./ics";

export interface AssignmentItem {
  course_number: string;
  course_name: string;
  source: "moodle" | "webwork" | "grpp";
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
const QUOTES_RE = /^["'“”«»]+|["'“”«»]+$/g;

export function titleStem(summary: string): { stem: string; kind: "opens" | "due" } {
  const s = summary.trim();
  if (OPENS_RE.test(s)) return { stem: s.replace(OPENS_RE, "").replace(QUOTES_RE, "").trim(), kind: "opens" };
  return { stem: s.replace(DUE_RE, "").replace(QUOTES_RE, "").trim() || s, kind: "due" };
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
      url: safeUrl(t.ev.url),
      opens_at: opensAt,
      due_at: t.ev.start.toISOString(),
    });
  }
  return { items, skippedNoCourse, courses };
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
