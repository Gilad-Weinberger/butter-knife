/**
 * Semester codes follow CheeseFork: YYYY + SS, where YYYY is the start of the
 * academic year and SS is 01 winter, 02 spring, 03 summer (202601 = winter
 * 2026-27, 202602 = spring 2027). The SAP catalog uses 200/201/202 instead.
 */

export type Season = "winter" | "spring" | "summer";

export interface SemesterCode {
  code: string;
  year: number;
  index: 1 | 2 | 3;
  season: Season;
}

const SEASONS: Record<1 | 2 | 3, Season> = { 1: "winter", 2: "spring", 3: "summer" };

export const SEMESTER_CODE_RE = /^\d{4}0[1-3]$/;

export function parseSemesterCode(code: string): SemesterCode | null {
  if (!SEMESTER_CODE_RE.test(code)) return null;
  const year = Number(code.slice(0, 4));
  const index = Number(code.slice(4)) as 1 | 2 | 3;
  return { code, year, index, season: SEASONS[index] };
}

export function semesterCode(year: number, index: 1 | 2 | 3): string {
  return `${year}${String(index).padStart(2, "0")}`;
}

/** SAP numbering: 200 winter, 201 spring, 202 summer. */
export function sapSemester(code: string): { year: number; sap: 200 | 201 | 202 } | null {
  const parsed = parseSemesterCode(code);
  if (!parsed) return null;
  return { year: parsed.year, sap: (199 + parsed.index) as 200 | 201 | 202 };
}

export function fromSap(year: number, sap: number): string | null {
  if (sap !== 200 && sap !== 201 && sap !== 202) return null;
  return semesterCode(year, (sap - 199) as 1 | 2 | 3);
}

/**
 * Moodle gets a new host every academic year. Assumption (plan C10): the host
 * is moodle{YY} for the academic year starting in 20YY. Stored per semester
 * and editable, so a wrong guess is a data fix, not a code fix.
 */
export function moodleHostFor(code: string): string | null {
  const parsed = parseSemesterCode(code);
  if (!parsed) return null;
  return `moodle${String(parsed.year % 100).padStart(2, "0")}.technion.ac.il`;
}

export function semesterNames(code: string): { he: string; en: string } | null {
  const p = parseSemesterCode(code);
  if (!p) return null;
  switch (p.season) {
    case "winter":
      return { he: `חורף ${p.year}-${p.year + 1}`, en: `Winter ${p.year}–${String((p.year + 1) % 100).padStart(2, "0")}` };
    case "spring":
      return { he: `אביב ${p.year + 1}`, en: `Spring ${p.year + 1}` };
    case "summer":
      return { he: `קיץ ${p.year + 1}`, en: `Summer ${p.year + 1}` };
  }
}

export interface SemesterRange {
  code: string;
  startsOn: string; // YYYY-MM-DD
  endsOn: string; // YYYY-MM-DD
}

/**
 * FR-SEM: the semester containing today; otherwise the next one to start;
 * otherwise the most recent one.
 */
export function pickCurrentSemester<T extends SemesterRange>(semesters: readonly T[], today: string): T | null {
  if (semesters.length === 0) return null;
  const inRange = semesters.find((s) => s.startsOn <= today && today <= s.endsOn);
  if (inRange) return inRange;
  const upcoming = [...semesters].filter((s) => s.startsOn > today).sort((a, b) => a.startsOn.localeCompare(b.startsOn));
  if (upcoming[0]) return upcoming[0];
  const past = [...semesters].sort((a, b) => b.endsOn.localeCompare(a.endsOn));
  return past[0] ?? null;
}

export function isPastSemester(s: SemesterRange, today: string): boolean {
  return s.endsOn < today;
}

/**
 * The semester to show: the profile's choice, unless that semester has ended and a
 * newer current one exists (the app has no semester picker to switch back by hand).
 */
export function preferredSemester(chosen: { code: string; endsOn: string } | null, current: string | null, today: string): string | null {
  if (!chosen) return current;
  if (current && chosen.endsOn < today && current > chosen.code) return current;
  return chosen.code;
}
