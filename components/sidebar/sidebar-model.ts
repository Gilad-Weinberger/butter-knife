/**
 * The sidebar's filtering, counting and grouping (PRD §6.2), kept pure so it can be unit-tested.
 * The work filters apply to open items only. Done and Ignored live in their own groups at the
 * bottom; ignored items show only under All (collapsed) and the Ignored filter.
 */
import type { SidebarFilter } from "@/lib/stores/ui";
import type { Item } from "@/shared/contracts/planning";
import { IGNORED, isOpen as isOpenStatus } from "@/shared/domain/status";

export const FILTERS: readonly SidebarFilter[] = ["all", "overdue", "week", "unplanned", "stuck", "ignored"];
export const WEEK_MS = 7 * 24 * 3600_000;
export const PERSONAL_GROUP = "personal";

/** Still to do: neither submitted nor ignored. */
export const isOpen = (i: Item) => isOpenStatus(i.status);
export const isIgnored = (i: Item) => i.status === IGNORED;
const dueMs = (i: Item) => (i.dueAt ? new Date(i.dueAt).getTime() : null);

/** Whether an item belongs under a filter. Only "ignored" takes ignored items; submitted never match. */
export function matches(item: Item, filter: SidebarFilter, now: number): boolean {
  if (filter === "ignored") return isIgnored(item);
  if (!isOpen(item)) return false;
  const due = dueMs(item);
  switch (filter) {
    case "all":
      return true;
    case "overdue":
      return due !== null && due < now;
    case "week":
      return due !== null && due >= now && due < now + WEEK_MS;
    case "unplanned":
      return item.plannedMinutes === 0;
    case "stuck":
      return item.status === "stuck";
  }
}

/** Case-insensitive match on the title, both course names and the course number. */
export function searchMatches(item: Item, q: string): boolean {
  const needle = q.trim().toLowerCase();
  if (!needle) return true;
  const hay = `${item.title} ${item.course?.nameHe ?? ""} ${item.course?.nameEn ?? ""} ${item.course?.number ?? ""}`.toLowerCase();
  return hay.includes(needle);
}

/** How many not-removed items each filter holds (open ones; ignored ones for "ignored"). */
export function filterCounts(items: readonly Item[], now: number): Record<SidebarFilter, number> {
  const counts = Object.fromEntries(FILTERS.map((f) => [f, 0])) as Record<SidebarFilter, number>;
  for (const i of items) {
    if (i.removed) continue;
    for (const f of FILTERS) if (matches(i, f, now)) counts[f]++;
  }
  return counts;
}

/** Removed last, then by due date (no due date last), then by title. */
export function compareCards(a: Item, b: Item, locale: string): number {
  if (a.removed !== b.removed) return a.removed ? 1 : -1;
  const da = dueMs(a);
  const db = dueMs(b);
  if (da !== db) {
    if (da === null) return 1;
    if (db === null) return -1;
    return da - db;
  }
  return a.title.localeCompare(b.title, locale);
}

export interface CardGroup {
  id: string;
  name: string;
  number: string | null;
  color: number | null;
  items: Item[];
}

/** Open items grouped by course, in a stable course-number order with personal tasks last. */
export function groupOpen(items: readonly Item[], opts: { locale: string; personalName: string }): CardGroup[] {
  const groups = new Map<string, CardGroup>();
  for (const i of items) {
    if (!isOpen(i)) continue;
    const id = i.course?.id ?? PERSONAL_GROUP;
    let g = groups.get(id);
    if (!g) {
      g = {
        id,
        name: i.course ? (opts.locale === "en" && i.course.nameEn ? i.course.nameEn : i.course.nameHe) : opts.personalName,
        number: i.course?.number ?? null,
        color: i.course?.colorIndex ?? null,
        items: [],
      };
      groups.set(id, g);
    }
    g.items.push(i);
  }
  for (const g of groups.values()) g.items.sort((a, b) => compareCards(a, b, opts.locale));
  return [...groups.values()].sort((a, b) => {
    if (a.number === null) return b.number === null ? 0 : 1;
    if (b.number === null) return -1;
    return a.number.localeCompare(b.number, undefined, { numeric: true }) || a.name.localeCompare(b.name, opts.locale);
  });
}

/** Ignored items in card order (due date, then title). */
export function ignoredItems(items: readonly Item[], locale: string): Item[] {
  return items.filter(isIgnored).sort((a, b) => compareCards(a, b, locale));
}

/** Submitted items, latest due date first; `limit` caps the list (undefined: all). */
export function recentDone(items: readonly Item[], limit?: number): Item[] {
  const done = items.filter((i) => i.status === "submitted").sort((a, b) => {
    const da = dueMs(a);
    const db = dueMs(b);
    if (da === db) return 0;
    if (da === null) return 1;
    if (db === null) return -1;
    return db - da;
  });
  return limit === undefined ? done : done.slice(0, limit);
}
