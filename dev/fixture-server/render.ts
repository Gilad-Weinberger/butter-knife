/**
 * Renders ICS fixture templates with dates relative to "today" (Jerusalem), so
 * the fixtures never go stale. Tokens:
 *   {{D+N HH:MM}}   UTC DATE-TIME  (e.g. 20261219T215900Z), N days from today, Jerusalem wall clock
 *   {{LD+N HH:MM}}  local DATE-TIME without Z, for TZID=Asia/Jerusalem properties
 *   {{DATE+N}}      DATE (YYYYMMDD)
 * N may be negative ({{D-2 23:59}}).
 */
import { TZDate } from "@date-fns/tz";

const TZ = "Asia/Jerusalem";
const pad = (n: number, w = 2) => String(n).padStart(w, "0");

function localDay(base: Date, offsetDays: number): { y: number; m: number; d: number } {
  const z = new TZDate(base.getTime(), TZ);
  const t = new TZDate(z.getFullYear(), z.getMonth(), z.getDate() + offsetDays, 12, 0, 0, TZ);
  return { y: t.getFullYear(), m: t.getMonth(), d: t.getDate() };
}

export function renderTemplate(template: string, now: Date = new Date()): string {
  return template.replace(/\{\{(D|LD|DATE)([+-]\d+)(?: (\d{2}):(\d{2}))?\}\}/g, (_, kind: string, off: string, hh?: string, mm?: string) => {
    const { y, m, d } = localDay(now, Number(off));
    if (kind === "DATE") return `${y}${pad(m + 1)}${pad(d)}`;
    const h = Number(hh ?? 0);
    const mi = Number(mm ?? 0);
    if (kind === "LD") return `${y}${pad(m + 1)}${pad(d)}T${pad(h)}${pad(mi)}00`;
    const utc = new Date(new TZDate(y, m, d, h, mi, 0, TZ).getTime());
    return `${utc.getUTCFullYear()}${pad(utc.getUTCMonth() + 1)}${pad(utc.getUTCDate())}T${pad(utc.getUTCHours())}${pad(utc.getUTCMinutes())}00Z`;
  });
}
