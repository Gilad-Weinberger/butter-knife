/**
 * CheeseFork schedule export → calendar events (lessons and exams), plan C7.
 *
 * Lessons look like "הרצאה 10 - מבוא למדעי המחשב מ'" and exams like
 * "מועד א' - מבוא למדעי המחשב מ'". The course number is used when present
 * (SUMMARY or DESCRIPTION); otherwise the database matches the course by its
 * exact Hebrew name in the feed's semester (ingest_replace_calendar_events).
 * Generic ICS feeds use the same shape with kind "external".
 */
import { extractCourseNumber } from "@/shared/domain/course-number";
import type { IcsEvent } from "./ics";

export interface CalendarEventItem {
  uid: string;
  kind: "lesson" | "exam" | "course_event" | "external";
  title: string;
  location: string | null;
  starts_at: string;
  ends_at: string;
  all_day: boolean;
  course_number: string | null;
  course_name: string | null;
  meta: Record<string, string>;
}

// Not \b: it only knows Latin letters, so it never matches after a Hebrew word.
const EXAM_RE = /^(מועד|בוחן|מבחן|exam|moed|quiz)(?![\p{L}\p{N}])/iu;

export function splitSummary(summary: string): { prefix: string | null; name: string } {
  const idx = summary.indexOf(" - ");
  if (idx < 0) return { prefix: null, name: summary.trim() };
  return { prefix: summary.slice(0, idx).trim(), name: summary.slice(idx + 3).trim() };
}

export function parseCheeseForkEvents(events: readonly IcsEvent[]): CalendarEventItem[] {
  return events.map((ev) => {
    const { prefix, name } = splitSummary(ev.summary);
    const number = extractCourseNumber(ev.summary) ?? extractCourseNumber(ev.description) ?? extractCourseNumber(ev.categories.join(" "));
    const isExam = EXAM_RE.test(prefix ?? ev.summary);
    const meta: Record<string, string> = {};
    if (prefix) meta.label = prefix.slice(0, 80);
    return {
      uid: ev.uid.slice(0, 300),
      kind: isExam ? "exam" : "lesson",
      title: ev.summary.slice(0, 300) || name,
      location: ev.location?.slice(0, 200) ?? null,
      starts_at: ev.start.toISOString(),
      ends_at: ev.end.toISOString(),
      all_day: ev.allDay,
      course_number: number,
      course_name: name.replace(/(?<!\d)\d{6,8}(?!\d)/g, "").replace(/^[\s\-–]+|[\s\-–]+$/g, "") || null,
      meta,
    };
  });
}

export function parseGenericEvents(events: readonly IcsEvent[]): CalendarEventItem[] {
  return events.map((ev) => ({
    uid: ev.uid.slice(0, 300),
    kind: "external",
    title: (ev.summary || "—").slice(0, 300),
    location: ev.location?.slice(0, 200) ?? null,
    starts_at: ev.start.toISOString(),
    ends_at: ev.end.toISOString(),
    all_day: ev.allDay,
    course_number: null,
    course_name: null,
    meta: {},
  }));
}
