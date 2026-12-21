/**
 * Which Moodle activities the student has already submitted, from two Moodle web-service
 * answers. Moodle builds the dashboard timeline ("action events") from each activity's
 * own callback, and an assignment drops out of it once it is submitted. So:
 *
 * - an event still in the action list          → pending
 * - an assignment due event not in the list     → submitted
 * - a quiz close event not in the list          → ask mod_quiz_get_user_attempts (a closed
 *                                                 quiz leaves the list whether or not it was
 *                                                 attempted)
 * - anything else (teacher events, forums, …)  → no opinion
 *
 * Teachers get no action events in their courses. If the action list is empty while several
 * assignments are still ahead, the answer is not trustworthy, so nothing is reported.
 * Pure, shared with the unit tests.
 */

export interface MoodleCalendarEvent {
  id: number;
  modulename?: string | null;
  eventtype?: string | null;
  instance?: number | null;
  timesort?: number | null;
  timestart?: number | null;
  /** Action events: the activity's own page (…/mod/assign/view.php?id=…). */
  url?: string | null;
}

/** An activity page on the student's own Moodle site, or null (other hosts, other pages). */
export function moodleActivityUrl(raw: string | null | undefined, wwwroot: string | URL): string | null {
  if (!raw) return null;
  try {
    const u = new URL(raw);
    const root = new URL(wwwroot);
    if (u.origin !== root.origin || !/^\/mod\/[a-z0-9_]+\/view\.php$/.test(u.pathname)) return null;
    return u.toString().slice(0, 1000);
  } catch {
    return null;
  }
}

/**
 * A Moodle event with no link of its own: its day in the Moodle calendar, where the event's block
 * links to the activity (the same link Technion++ opens and follows).
 */
export function moodleDayUrl(origin: string, dueAt: string, eventId: string): string {
  const time = Math.floor(new Date(dueAt).getTime() / 1000);
  return /^\d+$/.test(eventId) ? `${origin}/calendar/view.php?view=day&course=1&time=${time}#event_${eventId}` : `${origin}/calendar/view.php?view=day&time=${time}`;
}

/** True for a link to the activity itself, which a calendar link must not replace. */
export function isMoodleActivityUrl(url: string | null): boolean {
  return !!url && /\/mod\/[a-z0-9_]+\/view\.php\?/.test(url);
}

export interface QuizCheck {
  eventId: string;
  quizId: number;
}

export interface SubmissionClassification {
  submitted: string[];
  pending: string[];
  quizChecks: QuizCheck[];
  /** True when the answer looked like a teacher's view and was ignored. */
  untrusted: boolean;
}

/** Upcoming assignments that must be missing from an empty action list before we distrust it. */
export const UNTRUSTED_EMPTY_MIN = 3;

export function classifySubmissions(events: readonly MoodleCalendarEvent[], actionIds: ReadonlySet<number>, nowSec: number): SubmissionClassification {
  const out: SubmissionClassification = { submitted: [], pending: [], quizChecks: [], untrusted: false };
  const relevant = events.filter((e) => (e.modulename === "assign" && e.eventtype === "due") || (e.modulename === "quiz" && e.eventtype === "close"));

  const ahead = relevant.filter((e) => e.modulename === "assign" && (e.timesort ?? e.timestart ?? 0) > nowSec).length;
  if (actionIds.size === 0 && ahead >= UNTRUSTED_EMPTY_MIN) return { ...out, untrusted: true };

  for (const e of relevant) {
    const id = String(e.id);
    if (actionIds.has(e.id)) out.pending.push(id);
    else if (e.modulename === "assign") out.submitted.push(id);
    else if (e.instance) out.quizChecks.push({ eventId: id, quizId: e.instance });
  }
  return out;
}

/** The poll interval: tighter when one of the student's open Moodle items is due within a day. */
export function statusIntervalMinutes(pendingDueTimesSec: readonly number[], nowSec: number): number {
  return pendingDueTimesSec.some((t) => t > nowSec && t - nowSec < 24 * 3600) ? 10 : 30;
}
