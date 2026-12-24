import { normalizeText } from "./search";

/**
 * Finds an assignment's own files (questions, guidelines) on its course page. Moodle rarely says
 * which file belongs to which assignment, so this compares names, sections and places on the page.
 * Pure. A wrong guess is worse than none: when in doubt it finds nothing, and the student picks.
 */

export interface CourseItem {
  id: number;
  name: string;
  /** "resource" (a file), "folder", "assign", "quiz"… */
  module: string;
  instance: number;
  sectionId: number;
  section: string;
  /** Its place on the whole page. */
  position: number;
  visible: boolean;
}

export const FILE_MODULES = new Set(["resource", "folder"]);
export const MAX_FOUND = 3;
const ENOUGH = 5;

const HOMEWORK = "גיליונות|גליונות|גיליון|גליון|תרגיל בית|תרגילי בית|שיעורי בית|תרגיל|עבודת בית|עבודה|מטלה|שב|homework|assignment|exercises|exercise|problem set|sheet|hw|ps|ex|wet|dry";
const HOMEWORK_NUMBER = new RegExp(`(?:^|[^\\p{L}])(?:ה|ב|ל)?(?:${HOMEWORK})(?:\\s+(?:מספר|מס|number|no))?[\\s._#:-]*0*(\\d{1,2})(?!\\d)`, "u");
/** Not the questions, unless the assignment is called that too. */
const OTHER_KINDS = [/פתרו|תשובות|solution|\bsol\b|answers/u, /הרצא|lecture/u, /תרגול|tutorial|recitation/u, /סילבוס|syllabus/u, /מבחן|בחינה|\bexam/u, /ציונים|grades/u];
/** Words that say nothing about which homework it is. */
const COMMON = new Set(
  `${HOMEWORK.replaceAll(" ", "|")}|בית|הגשה|הגשת|להגשה|מספר|מס|שאלות|הנחיות|קובץ|קבצים|דף|של|את|עם|על|submission|submit|questions|instructions|file|files|the|of|and|for|pdf|docx|zip`.split("|"),
);

/** "תרגיל-בית_3" reads like "תרגיל בית 3". */
const clean = (name: string) => normalizeText(name.replace(/[-_–]+/g, " "));
const words = (name: string) => clean(name).split(/[^\p{L}\d]+/u).filter(Boolean);
export const homeworkNumber = (name: string): number | null => {
  const m = HOMEWORK_NUMBER.exec(clean(name));
  return m ? Number(m[1]) : null;
};
const meaningful = (name: string) => new Set(words(name).filter((w) => w.length > 1 && !/^\d+$/.test(w) && !COMMON.has(w)));
/** "הגשת גיליון 6" and "גיליון 6 - שאלות" are the same name. */
const core = (name: string) =>
  words(name)
    .filter((w) => !/^(הגשה|הגשת|להגשה|שאלות|הנחיות|קובץ|קבצים|דף|submission|submit|questions|instructions|file|files|pdf|docx|zip)$/.test(w))
    .join(" ");

export interface Scored {
  item: CourseItem;
  score: number;
  sameNumber: boolean;
}

/** Null: certainly not it. */
export function scoreItem(assignment: CourseItem, item: CourseItem): Scored | null {
  if (!item.visible || !FILE_MODULES.has(item.module)) return null;
  const [title, name] = [clean(assignment.name), clean(item.name)];
  if (OTHER_KINDS.some((kind) => kind.test(name) && !kind.test(title))) return null;
  const [want, has] = [homeworkNumber(assignment.name), homeworkNumber(item.name)];
  if (want !== null && has !== null && want !== has) return null;

  const sameNumber = want !== null && want === has;
  let score = sameNumber ? 3 : 0;
  if (item.sectionId === assignment.sectionId) score += 3;
  const mine = meaningful(assignment.name);
  score += Math.min(3, [...meaningful(item.name)].filter((w) => mine.has(w)).length);
  if (core(item.name) !== "" && core(item.name) === core(assignment.name)) score += 2;
  const away = Math.abs(item.position - assignment.position);
  if (away <= 1) score += 2;
  else if (away <= 3) score += 1;
  return { item, score, sameNumber };
}

/** The files that very likely belong to the assignment, best first. */
export function matchFiles(assignment: CourseItem, items: readonly CourseItem[]): CourseItem[] {
  const good = items
    .filter((i) => i.id !== assignment.id)
    .flatMap((i) => scoreItem(assignment, i) ?? [])
    .filter((s) => s.score >= ENOUGH)
    .sort((a, b) => b.score - a.score || Math.abs(a.item.position - assignment.position) - Math.abs(b.item.position - assignment.position));
  if (good.length === 0) return [];
  // Once some carry the assignment's number, the ones without are only neighbours.
  const numbered = good.filter((s) => s.sameNumber);
  if (numbered.length > 0) return numbered.slice(0, MAX_FOUND).map((s) => s.item);
  // Several equally good ones, and nothing says which: better to ask than to guess.
  const top = good.filter((s) => s.score === good[0]!.score);
  return top.length > 1 ? [] : [good[0]!.item];
}
