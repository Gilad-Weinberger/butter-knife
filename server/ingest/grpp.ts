/**
 * GR++ (grades.cs.technion.ac.il) calendar → assignment items (PRD FR-FEED-GRPP).
 *
 * The student's calendar lives at /cal/{uid}/{calendar password}. Rules from the PRD (until a
 * real export confirms the details, the parser is deliberately lenient about where the course
 * number sits):
 * - the homework id comes from the UID (`HW3`); the course number from CATEGORIES, SUMMARY,
 *   DESCRIPTION or the UID, whichever has one first;
 * - a UID containing `.PHW` marks a homework as submitted: it is not an assignment of its own;
 * - date-only events are due at 23:59 Asia/Jerusalem;
 * - titles matching the ban list (exams, lectures, tutorials…) are dropped;
 * - a body containing `icspasswordexpired` means the calendar password expired.
 */
import { TZDate } from "@date-fns/tz";
import { extractCourseNumber } from "@/shared/domain/course-number";
import type { IcsEvent } from "./ics";
import { descriptionToHtml, hashText, type AssignmentItem } from "./moodle";

const TZ = "Asia/Jerusalem";
const HW_RE = /HW\s*0*(\d+)/i;

export const DEFAULT_GRPP_BAN_LIST = ["exam", "moed", "lecture", "tutorial", "late", "מבחן", "מועד", "הרצאה", "תרגול"];

export class GrppPasswordExpiredError extends Error {
  constructor() {
    super("GR++ calendar password expired");
    this.name = "GrppPasswordExpiredError";
  }
}

/** GR++ answers an expired calendar password with a marker instead of events. */
export function assertGrppNotExpired(body: string): void {
  if (/icspasswordexpired/i.test(body)) throw new GrppPasswordExpiredError();
}

export interface GrppParseResult {
  items: AssignmentItem[];
  /** external_ids of homework marked submitted (`.PHW`). */
  submitted: string[];
  skippedNoCourse: number;
  skippedBanned: number;
  courses: Map<string, string>;
}

function courseOf(ev: IcsEvent): string | null {
  return extractCourseNumber(ev.categories.join(" ")) ?? extractCourseNumber(ev.summary) ?? extractCourseNumber(ev.description) ?? extractCourseNumber(ev.uid);
}

/** The course name: what's left of a category or the summary once the number and "HW n" are removed. */
function courseNameOf(ev: IcsEvent, number: string): string {
  const source = ev.categories.find((c) => extractCourseNumber(c) === number) ?? "";
  const name = source
    .replace(/(?<!\d)\d{6,8}(?!\d)/g, "")
    .replace(/^[\s\-–:|.]+|[\s\-–:|.]+$/g, "")
    .trim();
  return name || number;
}

function externalIdOf(ev: IcsEvent, number: string): string {
  const hw = HW_RE.exec(ev.uid);
  if (hw?.[1]) return `${number}:HW${hw[1]}`;
  const at = ev.uid.indexOf("@");
  return (at > 0 ? ev.uid.slice(0, at) : ev.uid).replace(/\.PHW/i, "").slice(0, 200);
}

/** All-day events are due at 23:59 that day in Jerusalem; timed events at their own time. */
export function dueAt(ev: IcsEvent): Date {
  if (!ev.allDay) return ev.start;
  const day = new TZDate(ev.start.getTime(), TZ);
  return new Date(new TZDate(day.getFullYear(), day.getMonth(), day.getDate(), 23, 59, 0, TZ).getTime());
}

function cleanTitle(summary: string, number: string): string {
  const t = summary
    .replace(new RegExp(`(?<!\\d)${number}(?!\\d)`, "g"), "")
    .replace(/^[\s\-–:|.]+|[\s\-–:|.]+$/g, "")
    .trim();
  return (t || summary).slice(0, 300);
}

function banned(title: string, banList: readonly string[]): boolean {
  const lower = title.toLowerCase();
  return banList.some((w) => w && new RegExp(`(^|[^\\p{L}])${w.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^\\p{L}]|$)`, "u").test(lower));
}

export function parseGrppEvents(events: readonly IcsEvent[], banList: readonly string[] = DEFAULT_GRPP_BAN_LIST): GrppParseResult {
  const courses = new Map<string, string>();
  const items: AssignmentItem[] = [];
  const submitted = new Set<string>();
  const seen = new Set<string>();
  let skippedNoCourse = 0;
  let skippedBanned = 0;

  for (const ev of events) {
    const number = courseOf(ev);
    if (!number) {
      skippedNoCourse++;
      continue;
    }
    const id = externalIdOf(ev, number);
    if (/\.PHW/i.test(ev.uid)) {
      submitted.add(id);
      continue;
    }
    if (banned(ev.summary, banList)) {
      skippedBanned++;
      continue;
    }
    if (seen.has(id)) continue;
    seen.add(id);
    if (!courses.has(number)) courses.set(number, courseNameOf(ev, number));
    items.push({
      course_number: number,
      course_name: courses.get(number) ?? number,
      source: "grpp",
      external_id: id,
      title: cleanTitle(ev.summary, number),
      description_html: descriptionToHtml(ev.description),
      description_hash: hashText(ev.description),
      url: ev.url && /^https:\/\//.test(ev.url) ? ev.url.slice(0, 1000) : null,
      opens_at: null,
      due_at: dueAt(ev).toISOString(),
    });
  }
  return { items, submitted: [...submitted], skippedNoCourse, skippedBanned, courses };
}

/**
 * The homework in this poll that has no submitted marker. Only these may be un-submitted
 * (ingest_apply_grpp_status), so an empty or broken feed body never reverts anything.
 * A calendar with no markers at all says nothing about submission (the real GR++ export has
 * none), so it reverts nothing either.
 */
export function grppPending(parsed: Pick<GrppParseResult, "items" | "submitted">): string[] {
  if (parsed.submitted.length === 0) return [];
  const submitted = new Set(parsed.submitted);
  return parsed.items.map((i) => i.external_id).filter((id) => !submitted.has(id));
}
