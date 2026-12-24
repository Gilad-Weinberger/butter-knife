/** Display formatting in the browser's time zone and the UI language. */

const DAY = 86_400_000;

function startOfLocalDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

export function formatTime(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso));
}

export function formatDate(iso: string, locale: string, opts: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short" }): string {
  return new Intl.DateTimeFormat(locale, opts).format(new Date(iso));
}

export function formatDateTime(iso: string, locale: string): string {
  return `${formatDate(iso, locale)} · ${formatTime(iso, locale)}`;
}

/** "3 hours ago", "yesterday". */
export function formatAgo(iso: string, locale: string, now = new Date()): string {
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  // Hebrew adds the number again: "לפני שעה (1)".
  const say = (n: number, unit: "minute" | "hour" | "day") => rtf.format(n, unit).replace(/\s*\(.*\)/, "");
  const minutes = Math.min(0, Math.round((new Date(iso).getTime() - now.getTime()) / 60_000));
  if (minutes > -60) return say(minutes, "minute");
  if (minutes > -24 * 60) return say(Math.round(minutes / 60), "hour");
  const days = Math.round((startOfLocalDay(new Date(iso)) - startOfLocalDay(now)) / DAY);
  return days > -30 ? say(days, "day") : formatDate(iso, locale, { day: "numeric", month: "short", year: "numeric" });
}

export type DueTone = "overdue" | "soon" | "normal" | "none";

/** "Today 23:59", "Tomorrow 20:00", "in 5 days", "2 days ago". */
export function describeDue(iso: string | null, locale: string, now = new Date()): { text: string; tone: DueTone } {
  if (!iso) return { text: "", tone: "none" };
  const due = new Date(iso);
  const days = Math.round((startOfLocalDay(due) - startOfLocalDay(now)) / DAY);
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  // Hebrew adds the number again: "לפני שעה (1)".
  const say = (n: number, unit: "minute" | "hour" | "day") => rtf.format(n, unit).replace(/\s*\(.*\)/, "");
  const time = formatTime(iso, locale);
  const overdue = due.getTime() < now.getTime();
  let text: string;
  if (days === 0 || days === 1 || days === -1) text = `${rtf.format(days, "day")} ${time}`;
  else if (days > 0 && days < 7) text = `${formatDate(iso, locale, { weekday: "long" })} ${time}`;
  else text = rtf.format(days, "day");
  const capitalized = text.charAt(0).toUpperCase() + text.slice(1);
  return { text: capitalized, tone: overdue ? "overdue" : due.getTime() - now.getTime() < 48 * 3600_000 ? "soon" : "normal" };
}

export function formatMinutes(min: number, locale: string): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  const nf = new Intl.NumberFormat(locale);
  if (locale.startsWith("he")) return h && m ? `${nf.format(h)} ש׳ ${nf.format(m)} ד׳` : h ? `${nf.format(h)} ש׳` : `${nf.format(m)} ד׳`;
  return h && m ? `${h}h ${m}m` : h ? `${h}h` : `${m}m`;
}

/** "240 KB", "1.2 MB", kept in that order inside Hebrew text too. */
export function formatSize(bytes: number, locale: string): string {
  const mega = bytes >= 1_000_000;
  const value = mega ? bytes / 1_000_000 : Math.max(1, Math.round(bytes / 1000));
  return `\u2066${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(value)} ${mega ? "MB" : "KB"}\u2069`;
}
