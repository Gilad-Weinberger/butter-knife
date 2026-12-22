/**
 * Midterms from the SAP catalog. CheeseFork's calendar export has the finals
 * (מועד א', מועד ב') but never the midterms, so those come from the course's own
 * catalog entry: "בוחן מועד א": "22-12-2026 18:30 - 20:30" (the hours may be missing).
 */
import { jerusalemTime } from "./time";

export interface Midterm {
  /** "בוחן מועד א'" */
  label: string;
  /** YYYY-MM-DD */
  date: string;
  /** HH:mm in Jerusalem; both null when the hours aren't published. */
  start: string | null;
  end: string | null;
}

export interface MidtermCourse {
  id: string;
  nameHe: string;
  colorIndex: number;
  hidden: boolean;
}

export interface MidtermEvent {
  id: string;
  courseId: string;
  colorIndex: number;
  title: string;
  label: string;
  start: Date;
  end: Date;
  allDay: boolean;
}

const MOEDS = ["א", "ב", "ג", "ד", "ה", "ו"];
const ENTRY_RE = /^(\d{1,2})-(\d{1,2})-(\d{4})(?:\s+(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2}))?/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

const pad = (n: string) => n.padStart(2, "0");

function isRealDate(iso: string): boolean {
  const d = new Date(`${iso}T00:00:00Z`);
  return DATE_RE.test(iso) && !Number.isNaN(d.getTime()) && d.toISOString().startsWith(iso);
}

/** Reads the "בוחן מועד X" fields of a catalog entry. Malformed entries are skipped. */
export function buildMidterms(general: Readonly<Record<string, unknown>>): Midterm[] {
  const out: Midterm[] = [];
  for (const moed of MOEDS) {
    const raw = general[`בוחן מועד ${moed}`];
    if (typeof raw !== "string") continue;
    const seen = new Set<string>();
    for (const part of raw.split(/\r?\n\s*\r?\n/)) {
      const m = ENTRY_RE.exec(part.trim());
      if (!m) continue;
      const date = `${m[3]}-${pad(m[2]!)}-${pad(m[1]!)}`;
      if (!isRealDate(date)) continue;
      const start = m[4] ? `${pad(m[4])}:${m[5]}` : null;
      const end = m[6] ? `${pad(m[6])}:${m[7]}` : null;
      const timed = start !== null && end !== null && TIME_RE.test(start) && TIME_RE.test(end) && start < end;
      const key = timed ? `${date} ${start} ${end}` : date;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ label: `בוחן מועד ${moed}'`, date, start: timed ? start : null, end: timed ? end : null });
    }
  }
  return out;
}

/** The stored column (untyped JSON) back to midterms; anything unexpected is dropped. */
function readMidterms(raw: unknown): Midterm[] {
  if (!Array.isArray(raw)) return [];
  return (raw as Array<Partial<Midterm> | null>).flatMap((m) => {
    if (!m || typeof m.label !== "string" || typeof m.date !== "string" || !isRealDate(m.date)) return [];
    const timed = typeof m.start === "string" && typeof m.end === "string" && TIME_RE.test(m.start) && TIME_RE.test(m.end);
    return [{ label: m.label, date: m.date, start: timed ? m.start! : null, end: timed ? m.end! : null }];
  });
}

/** When a midterm takes place. Without hours it is all day (the end is the next midnight). */
export function midtermTimes(m: Midterm): { start: Date; end: Date; allDay: boolean } {
  const [y, mo, d] = m.date.split("-").map(Number) as [number, number, number];
  if (!m.start || !m.end) return { start: jerusalemTime(y, mo - 1, d), end: jerusalemTime(y, mo - 1, d + 1), allDay: true };
  const at = (t: string) => jerusalemTime(y, mo - 1, d, Number(t.slice(0, 2)), Number(t.slice(3, 5)));
  return { start: at(m.start), end: at(m.end), allDay: false };
}

/**
 * What students call it: "בוחן אמצע". The catalog's "בוחן מועד א'" reads like the final's
 * מועד א', so the moed is added only when the course has more than one.
 */
function displayLabel(m: Midterm, all: readonly Midterm[]): string {
  const several = new Set(all.map((x) => x.label)).size > 1;
  return several ? `בוחן אמצע (${m.label.replace(/^בוחן\s+/, "")})` : "בוחן אמצע";
}

/** The midterms in a range, only for the given courses (the student's own) and never for hidden ones. */
export function midtermEvents(
  courses: readonly MidtermCourse[],
  rows: ReadonlyArray<{ id: string; midterms: unknown }>,
  range: { from: Date; to: Date },
): MidtermEvent[] {
  const mine = new Map(courses.filter((c) => !c.hidden).map((c) => [c.id, c]));
  return rows.flatMap((row) => {
    const course = mine.get(row.id);
    if (!course) return [];
    const all = readMidterms(row.midterms);
    return all.flatMap((m, i) => {
      const t = midtermTimes(m);
      if (t.start >= range.to || t.end <= range.from) return [];
      const label = displayLabel(m, all);
      return [{ id: `mid:${course.id}:${i}`, courseId: course.id, colorIndex: course.colorIndex, title: `${label} - ${course.nameHe}`, label, ...t }];
    });
  });
}
