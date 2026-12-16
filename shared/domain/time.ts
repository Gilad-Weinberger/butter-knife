/**
 * Time helpers. The server reasons in Asia/Jerusalem (week starts Sunday, date-
 * only deadlines mean 23:59 local). The client displays in the browser's zone.
 */
import { TZDate } from "@date-fns/tz";
import { addDays, startOfDay, startOfWeek } from "date-fns";

export const TZ = "Asia/Jerusalem";
export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const SNAP_MINUTES = 15;

/** Today's date (YYYY-MM-DD) in Jerusalem. */
export function todayInJerusalem(now: Date = new Date()): string {
  return toJerusalemDate(now);
}

export function toJerusalemDate(date: Date): string {
  const d = new TZDate(date.getTime(), TZ);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** A local Jerusalem wall-clock time as an absolute instant. */
export function jerusalemTime(year: number, monthIndex: number, day: number, hour = 0, minute = 0): Date {
  return new Date(new TZDate(year, monthIndex, day, hour, minute, 0, TZ).getTime());
}

/** A date-only deadline ("2027-01-07") means 23:59 Jerusalem time that day. */
export function dateOnlyDeadline(isoDate: string): Date {
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) throw new Error(`invalid date: ${isoDate}`);
  return jerusalemTime(y, m - 1, d, 23, 59);
}

/** Sunday 00:00 Jerusalem of the week containing `date`. */
export function startOfJerusalemWeek(date: Date): Date {
  const local = new TZDate(date.getTime(), TZ);
  return new Date(startOfWeek(local, { weekStartsOn: 0 }).getTime());
}

export function startOfJerusalemDay(date: Date): Date {
  return new Date(startOfDay(new TZDate(date.getTime(), TZ)).getTime());
}

export function addJerusalemDays(date: Date, days: number): Date {
  return new Date(addDays(new TZDate(date.getTime(), TZ), days).getTime());
}

/** Rounds to the nearest 15-minute boundary. */
export function snapTo15(date: Date): Date {
  const step = SNAP_MINUTES * MINUTE;
  return new Date(Math.round(date.getTime() / step) * step);
}

export function isSnapped(date: Date): boolean {
  return date.getTime() % (SNAP_MINUTES * MINUTE) === 0;
}

export function hoursBetween(from: Date, to: Date): number {
  return (to.getTime() - from.getTime()) / HOUR;
}
