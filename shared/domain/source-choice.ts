import { FEED_SOURCES, type FeedSource } from "../contracts/courses";
import { isCsCourse } from "./course-number";

/** A course as given in one semester: what a source serves can change between semesters. */
export interface CourseInSemester {
  number: string;
  semester: string;
}

/** CS courses that don't use GR++ in a given semester (semester code → course numbers). */
const NO_GRPP: Readonly<Record<string, readonly string[]>> = {
  "202601": ["234114", "234117"], // winter 2026/27
};

/** GR++ serves CS courses (234xxx / 236xxx) only, minus NO_GRPP: elsewhere it is never offered nor shown. */
export function sourceAllowed(source: FeedSource, course: CourseInSemester): boolean {
  if (source !== "grpp") return true;
  return isCsCourse(course.number) && !NO_GRPP[course.semester]?.includes(course.number);
}

export const isFeedSource = (s: string): s is FeedSource => (FEED_SOURCES as readonly string[]).includes(s);

/** The sources whose assignments a student does not see for a course: the ones turned off, and GR++ where the course doesn't use it. */
export function effectiveMuted(course: CourseInSemester, muted: readonly string[]): FeedSource[] {
  return FEED_SOURCES.filter((s) => !sourceAllowed(s, course) || muted.includes(s));
}

/** What to store for a course's choice: only offs of sources the course can have. */
export function storedMuted(course: CourseInSemester, mutedSources: readonly FeedSource[]): FeedSource[] {
  return FEED_SOURCES.filter((s) => sourceAllowed(s, course) && mutedSources.includes(s));
}
