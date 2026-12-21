/**
 * Today's focus ranking and the suggested work-session length
 * (PRD §6.2 sidebar structure, §5.3 Flow B step 2).
 */
import { isOpen, type Status } from "./status";
import { HOUR } from "./time";

export const FOCUS_LIMIT = 3;
export const DEFAULT_ESTIMATE_HOURS = 3;
export const STUCK_BOOST = 1.5;

export interface FocusCandidate {
  id: string;
  status: Status;
  progress: number; // 0..100
  dueAt: Date | null; // personal due date if overridden
  estimateHours: number | null; // personal, else crowd median, else null
}

/** Hours of work left: estimate × (1 − progress). */
export function remainingHours(c: Pick<FocusCandidate, "estimateHours" | "progress">): number {
  const estimate = c.estimateHours ?? DEFAULT_ESTIMATE_HOURS;
  return Math.max(0, estimate * (1 - c.progress / 100));
}

/**
 * Up to 3 open items. Overdue items come first (earliest first); the rest are
 * ranked by remaining work ÷ hours left, with a boost for Stuck. Submitted and ignored
 * items, and items without a due date, never appear.
 */
export function rankFocus(items: readonly FocusCandidate[], now: Date, limit = FOCUS_LIMIT): string[] {
  const open = items.filter((i) => isOpen(i.status) && i.dueAt !== null);
  const overdue = open
    .filter((i) => (i.dueAt as Date).getTime() < now.getTime())
    .sort((a, b) => (a.dueAt as Date).getTime() - (b.dueAt as Date).getTime());
  const upcoming = open
    .filter((i) => (i.dueAt as Date).getTime() >= now.getTime())
    .map((i) => {
      const hoursLeft = Math.max(((i.dueAt as Date).getTime() - now.getTime()) / HOUR, 1);
      const boost = i.status === "stuck" ? STUCK_BOOST : 1;
      return { id: i.id, score: (remainingHours(i) / hoursLeft) * boost, due: (i.dueAt as Date).getTime() };
    })
    .sort((a, b) => b.score - a.score || a.due - b.due);
  return [...overdue.map((i) => i.id), ...upcoming.map((i) => i.id)].slice(0, limit);
}

const MIN_SESSION_MIN = 30;
const MAX_SESSION_MIN = 180;
const DEFAULT_SESSION_MIN = 90;

/**
 * clamp(30m, hours / ceil(hours / 2.5), 3h), rounded to 15 minutes. Uses the
 * crowd median, else the personal estimate, else 1.5 h.
 */
export function suggestedSessionMinutes(crowdMedianHours: number | null, personalEstimateHours: number | null): number {
  const hours = crowdMedianHours ?? personalEstimateHours;
  if (!hours || hours <= 0) return DEFAULT_SESSION_MIN;
  const sessions = Math.max(1, Math.ceil(hours / 2.5));
  const minutes = (hours / sessions) * 60;
  const clamped = Math.min(MAX_SESSION_MIN, Math.max(MIN_SESSION_MIN, minutes));
  return Math.round(clamped / 15) * 15;
}
