/**
 * Gradescope matching rules (docs/ingestion.md "Gradescope"). Pure, unit-tested.
 * - courses: a Gradescope course → one of the student's Technion courses
 * - homework: one Moodle assignment is often several Gradescope ones (one per question)
 * When in doubt nothing matches: a wrong merge hides a deadline, a missed one only shows two cards.
 */
import type { GradescopeAsk, GradescopeChoices, GradescopeCourse } from "../contracts/gradescope";
import { extractCourseNumber } from "./course-number";
import { parseSemesterCode } from "./semester";

// ---- Courses ----

const SEASON_WORDS: ReadonlyArray<[RegExp, "winter" | "spring" | "summer"]> = [
  [/fall|autumn|winter|חורף|סתיו/i, "winter"],
  [/spring|אביב/i, "spring"],
  [/summer|קיץ/i, "summer"],
];

/** Whether Gradescope's term heading ("Fall 2026") is this semester. Winter 2026-27 is "Fall 2026", "Winter 2026" or "Winter 2027". */
export function termFit(term: string | null, semester: string): "fits" | "other" | "unknown" {
  const sem = parseSemesterCode(semester);
  const season = SEASON_WORDS.find(([re]) => re.test(term ?? ""))?.[1];
  const year = Number(/(?<!\d)20\d{2}(?!\d)/.exec(term ?? "")?.[0]);
  if (!sem || !season || !year) return "unknown";
  if (season !== sem.season) return "other";
  if (season !== "winter") return year === sem.year + 1 ? "fits" : "other";
  if (year === sem.year) return "fits";
  return year === sem.year + 1 && !/fall|autumn|סתיו/i.test(term ?? "") ? "fits" : "other";
}

export interface CourseMatch {
  read: Array<{ id: string; courseNumber: string }>;
  ask: GradescopeAsk[];
}

/**
 * The student's saved choice wins. Otherwise a course number in the name counts when they take
 * that course and the term is this semester's. Everything else is theirs to match.
 */
export function matchCourses(courses: readonly GradescopeCourse[], semester: string, enrolled: ReadonlySet<string>, choices: GradescopeChoices): CourseMatch {
  const out: CourseMatch = { read: [], ask: [] };
  const seen = new Set<string>();
  for (const c of courses) {
    if (seen.has(c.id)) continue;
    seen.add(c.id);
    const choice = choices[c.id];
    if (choice === null) continue;
    if (choice !== undefined) {
      // Chosen for a course they don't take this semester: an earlier semester's choice.
      if (enrolled.has(choice)) out.read.push({ id: c.id, courseNumber: choice });
      continue;
    }
    const fit = termFit(c.term, semester);
    const number = extractCourseNumber(c.shortName) ?? extractCourseNumber(c.fullName);
    if (fit === "fits" && number && enrolled.has(number)) out.read.push({ id: c.id, courseNumber: number });
    else out.ask.push({ id: c.id, name: (c.shortName === c.fullName ? c.shortName : [c.shortName, c.fullName].filter(Boolean).join(" · ")) || c.id, term: c.term, otherTerm: fit === "other" });
  }
  return out;
}

// ---- Homework ----

const NUM = String.raw`\s*(?:number|no\.?|num\.?|מספר|מס['׳]?)?\s*[#:.\-–_]?\s*0*(\d{1,2})(?!\d)`;
/** Words that name a homework. Tried first: "HW 3 Exercise 2" is homework 3. */
const STRONG_RE = new RegExp(String.raw`(?:(?<![a-z])(?:home\s*-?work|h\.?w\.?|assignment|problem\s*set|p-?set)|(?<![א-ת])(?:תרגיל[י]?\s*בית|שיעורי?\s*בית|עבודת\s*בית|גיליון|גליון|מטלה|ת["״']?ב|ש["״']?ב))${NUM}`, "i");
/** Words that may name a homework or a question in it. */
const WEAK_RE = new RegExp(String.raw`(?:(?<![a-z])(?:exercise|sheet|ex\.?)|(?<![א-ת])תרגיל)${NUM}`, "i");

/** Where a title names its homework. */
export const homeworkMatch = (title: string) => STRONG_RE.exec(title) ?? WEAK_RE.exec(title);

export interface HomeworkKey {
  number: number;
  kind: "dry" | "wet" | null;
}

/** The homework a title names: "HW 3 Q1", "HW3 - Question 2" and "תרגיל בית 3" are all homework 3. */
export function homeworkKey(title: string): HomeworkKey | null {
  const m = homeworkMatch(title);
  if (!m?.[1]) return null;
  const dry = /(?<![a-z])dry(?![a-z])|יבש/i.test(title);
  const wet = /(?<![a-z])wet(?![a-z])|רטוב/i.test(title);
  return { number: Number(m[1]), kind: dry === wet ? null : dry ? "dry" : "wet" };
}

/** How far apart the two sites' deadlines for the same homework may be. */
export const MATCH_WINDOW_MS = 48 * 3600_000;

export interface MatchItem {
  id: string;
  courseId: string;
  title: string;
  dueAt: string;
}

/** The Moodle assignment a Gradescope one is a part of, or null unless exactly one fits. */
export function findBase(part: MatchItem, moodle: readonly MatchItem[]): string | null {
  const key = homeworkKey(part.title);
  if (!key) return null;
  const sameNumber = moodle.filter((m) => m.courseId === part.courseId && homeworkKey(m.title)?.number === key.number);
  const fits = sameNumber.filter((m) => {
    const kind = homeworkKey(m.title)!.kind;
    // A Moodle "dry" homework takes only parts that say dry; a plain one takes both.
    return (kind === null || kind === key.kind) && Math.abs(Date.parse(m.dueAt) - Date.parse(part.dueAt)) <= MATCH_WINDOW_MS;
  });
  // "HW 2" and "HW 2 wet" both in Moodle: a wet part belongs to the one that says so.
  const exact = fits.filter((m) => homeworkKey(m.title)!.kind === key.kind);
  const pool = exact.length ? exact : fits;
  return pool.length === 1 ? pool[0]!.id : null;
}

/** The merged card's deadline: the earliest part still to submit, or the last one once all are in. */
export function mergedDueAt(parts: ReadonlyArray<{ dueAt: string; submitted: boolean }>): string | null {
  const byDue = [...parts].sort((a, b) => Date.parse(a.dueAt) - Date.parse(b.dueAt));
  return (byDue.find((p) => !p.submitted) ?? byDue[byDue.length - 1])?.dueAt ?? null;
}

// ---- Ids and links ----

export const gradescopeExternalId = (courseId: string, assignmentId: string) => `gs:${courseId}:${assignmentId}`;

/** The assignment's own page. Built from ids, so a student's submission link is never stored. */
export const gradescopeUrl = (courseId: string, assignmentId: string) => `https://www.gradescope.com/courses/${courseId}/assignments/${assignmentId}`;
