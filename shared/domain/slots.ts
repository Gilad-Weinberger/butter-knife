/**
 * Suggested work slots (PRD §5.3 Flow B, FR-PLAN): the nearest free slots
 * before a deadline, inside waking hours in Jerusalem, that don't overlap
 * lessons, exams or other work blocks. Pure and unit-tested.
 */
import { TZDate } from "@date-fns/tz";
import { MINUTE, SNAP_MINUTES, TZ } from "./time";

export interface Interval {
  start: Date;
  end: Date;
}

export interface SlotOptions {
  now: Date;
  deadline: Date | null;
  minutes: number;
  busy: readonly Interval[];
  count?: number;
  /** Waking-hours window in Jerusalem local time. */
  dayStartHour?: number;
  dayEndHour?: number;
  /** How far ahead to look when there is no deadline. */
  horizonDays?: number;
  /** Minimum gap kept around busy intervals. */
  bufferMinutes?: number;
}

const STEP = SNAP_MINUTES * MINUTE;

function ceilToStep(d: Date): Date {
  return new Date(Math.ceil(d.getTime() / STEP) * STEP);
}

function localHour(d: Date): number {
  const z = new TZDate(d.getTime(), TZ);
  return z.getHours() + z.getMinutes() / 60;
}

/** The next instant at `hour`:00 Jerusalem time on the same or following day. */
function nextDayStart(d: Date, hour: number): Date {
  const z = new TZDate(d.getTime(), TZ);
  const sameDay = new TZDate(z.getFullYear(), z.getMonth(), z.getDate(), hour, 0, 0, TZ);
  if (sameDay.getTime() > d.getTime()) return new Date(sameDay.getTime());
  return new Date(new TZDate(z.getFullYear(), z.getMonth(), z.getDate() + 1, hour, 0, 0, TZ).getTime());
}

export function findFreeSlots(opts: SlotOptions): Interval[] {
  const count = opts.count ?? 3;
  const startHour = opts.dayStartHour ?? 8;
  const endHour = opts.dayEndHour ?? 22;
  const buffer = (opts.bufferMinutes ?? 0) * MINUTE;
  const len = Math.max(SNAP_MINUTES, opts.minutes) * MINUTE;
  const limit = opts.deadline ?? new Date(opts.now.getTime() + (opts.horizonDays ?? 14) * 86_400_000);
  const busy = [...opts.busy]
    .map((b) => ({ start: b.start.getTime() - buffer, end: b.end.getTime() + buffer }))
    .sort((a, b) => a.start - b.start);

  const out: Interval[] = [];
  let t = ceilToStep(opts.now);
  let guard = 0;
  while (out.length < count && t.getTime() + len <= limit.getTime() && guard++ < 5000) {
    const h = localHour(t);
    if (h < startHour) {
      t = nextDayStart(t, startHour); // later today, since it's before the start hour
      continue;
    }
    const end = new Date(t.getTime() + len);
    if (h >= endHour || localHour(end) > endHour || localHour(end) < h) {
      t = nextDayStart(t, startHour);
      continue;
    }
    const clash = busy.find((b) => b.start < end.getTime() && b.end > t.getTime());
    if (clash) {
      t = ceilToStep(new Date(clash.end));
      continue;
    }
    out.push({ start: t, end });
    // The next suggestion starts after this one plus a breather, and on a different part of the day.
    t = ceilToStep(new Date(end.getTime() + 60 * MINUTE));
  }
  return out;
}
