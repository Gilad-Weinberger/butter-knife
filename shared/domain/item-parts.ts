/**
 * Merging Gradescope parts into their Moodle card (docs/ingestion.md "Gradescope"). Pure.
 */
import type { Item, ItemPart } from "../contracts/planning";
import { mergedDueAt } from "./gradescope-match";

/** One student's row about a Gradescope assignment (public.gradescope_items). */
export interface PartRow {
  assignmentId: string;
  baseId: string | null;
  submitted: boolean;
}

export const toPart = (i: Pick<Item, "id" | "title" | "url" | "dueAt" | "canonicalDueAt">, submitted: boolean): ItemPart => ({
  id: i.id,
  title: i.title,
  url: i.url,
  submitted,
  dueAt: i.dueAt ?? i.canonicalDueAt ?? "",
});

export const sortParts = (parts: readonly ItemPart[]) => [...parts].sort((a, b) => a.dueAt.localeCompare(b.dueAt) || a.title.localeCompare(b.title, undefined, { numeric: true }));

/** A Moodle item with its parts: the deadline follows Gradescope, where the homework is handed in. */
export function withParts<T extends Item>(base: T, parts: readonly ItemPart[]): T {
  if (parts.length === 0) return base;
  return { ...base, parts: sortParts(parts), dueAt: mergedDueAt(parts) ?? base.dueAt, extended: false };
}

/**
 * The cards to show. A Gradescope assignment the student's own account didn't report is left
 * out; one that belongs to a Moodle card on the list folds into it; the rest stay as they are
 * (also when Moodle is turned off for the course, or the Moodle assignment was removed).
 */
export function foldParts(items: readonly Item[], rows: readonly PartRow[]): Item[] {
  const row = new Map(rows.map((r) => [r.assignmentId, r]));
  const bases = new Set(items.filter((i) => i.source === "moodle" && !i.removed).map((i) => i.id));
  const parts = new Map<string, Item[]>();
  const cards: Item[] = [];
  for (const i of items) {
    if (i.source !== "gradescope") {
      cards.push(i);
      continue;
    }
    const r = row.get(i.id);
    if (!r) continue;
    if (!r.baseId || !bases.has(r.baseId)) cards.push(i);
    else if (!i.removed) parts.set(r.baseId, [...(parts.get(r.baseId) ?? []), i]);
  }
  return cards.map((c) => {
    const own = parts.get(c.id);
    if (!own) return c;
    // Time planned on a part before it was merged still counts for the homework.
    const planned = own.reduce((n, p) => n + p.plannedMinutes, c.plannedMinutes);
    return withParts({ ...c, plannedMinutes: planned }, own.map((p) => toPart(p, row.get(p.id)!.submitted)));
  });
}
