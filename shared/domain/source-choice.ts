import { FEED_SOURCES, type FeedSource } from "../contracts/courses";
import { isCsCourse } from "./course-number";

/** GR++ serves CS courses (234xxx / 236xxx) only: elsewhere it is never offered nor shown. */
export function sourceAllowed(source: FeedSource, courseNumber: string): boolean {
  return source !== "grpp" || isCsCourse(courseNumber);
}

export const isFeedSource = (s: string): s is FeedSource => (FEED_SOURCES as readonly string[]).includes(s);

/** The sources whose assignments a student does not see for a course: the ones turned off, and GR++ outside CS. */
export function effectiveMuted(courseNumber: string, muted: readonly string[]): FeedSource[] {
  return FEED_SOURCES.filter((s) => !sourceAllowed(s, courseNumber) || muted.includes(s));
}

/** What to store for a course's choice: only offs of sources the course can have. */
export function storedMuted(courseNumber: string, mutedSources: readonly FeedSource[]): FeedSource[] {
  return FEED_SOURCES.filter((s) => sourceAllowed(s, courseNumber) && mutedSources.includes(s));
}
