import type { Item } from "../contracts/planning";
import { IGNORED, isOpen } from "./status";

/**
 * Finding an assignment by what a student remembers of it. Runs in the browser on items that are
 * already loaded: the words never leave the page.
 */

type Searchable = Pick<Item, "title" | "course">;
export const MAX_RESULTS = 50;
export const DUE_SOON = 8;

/** Lower case, single spaces, and without Hebrew vowel marks or any kind of quote: חדו״א = חדו"א = חדוא. */
export function normalizeText(s: string): string {
  return s
    .normalize("NFKC")
    .replace(/[\u0591-\u05BD\u05BF-\u05C7]/g, "")
    .replace(/["'`׳״‘’“”]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** Every typed word appears in the title, a course name or the course number, in any order. */
export function matchesText(item: Searchable, q: string): boolean {
  const words = normalizeText(q).split(" ").filter(Boolean);
  if (words.length === 0) return true;
  const hay = normalizeText(`${item.title} ${item.course?.nameHe ?? ""} ${item.course?.nameEn ?? ""}`);
  const number = item.course?.number ?? "";
  return words.every((w) => {
    // "3" is homework 3: not 13, and not a digit of some course number.
    if (/^\d{1,2}$/.test(w)) return new RegExp(`(?<!\\d)${w}(?!\\d)`).test(hay);
    return hay.includes(w) || number.includes(w);
  });
}

const rank = (i: Item) => (i.status === IGNORED ? 4 : i.removed ? 3 : !isOpen(i.status) ? 2 : i.dueAt ? 0 : 1);

/** Open by due date, then open without one, then done, removed and ignored. */
function compare(a: Item, b: Item): number {
  const by = rank(a) - rank(b);
  if (by !== 0) return by;
  const da = a.dueAt ? Date.parse(a.dueAt) : Infinity;
  const db = b.dueAt ? Date.parse(b.dueAt) : Infinity;
  // Of the finished ones, the latest is the likelier target.
  if (da !== db) return rank(a) >= 2 ? (Number.isFinite(da) && Number.isFinite(db) ? db - da : da - db) : da - db;
  return a.title.localeCompare(b.title);
}

/** What the search box shows: the matches or, before anything is typed, what's due next. */
export function searchItems(items: readonly Item[], q: string, now: number): Item[] {
  if (!normalizeText(q)) {
    return items
      .filter((i) => isOpen(i.status) && !i.removed && i.dueAt && Date.parse(i.dueAt) >= now)
      .sort(compare)
      .slice(0, DUE_SOON);
  }
  return items
    .filter((i) => matchesText(i, q))
    .sort(compare)
    .slice(0, MAX_RESULTS);
}
