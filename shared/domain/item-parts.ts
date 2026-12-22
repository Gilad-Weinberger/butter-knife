/**
 * Joining Gradescope assignments into one card (docs/ingestion.md "Gradescope"). Pure.
 * - parts of a Moodle homework fold into its card
 * - the questions of one homework that isn't on Moodle share a card of their own
 */
import type { Item, ItemPart } from "../contracts/planning";
import { homeworkKey, homeworkMatch, mergedDueAt } from "./gradescope-match";
import { IGNORED, isOpen, type StateValues } from "./status";

/** One student's row about a Gradescope assignment (public.gradescope_items). */
export interface PartRow {
  assignmentId: string;
  baseId: string | null;
  submitted: boolean;
  /** The student attached or separated it by hand. */
  manual: boolean;
  externalId: string | null;
  firstSeenAt: string;
}

export interface JoinSettings {
  /** Fold parts into their Moodle card. */
  twins: boolean;
  /** Join the questions of a homework that has no Moodle card. */
  questions: boolean;
}

export const joinSettings = (prefs: { joinMoodleTwins?: boolean; joinGradescopeQuestions?: boolean }): JoinSettings => ({
  twins: prefs.joinMoodleTwins ?? true,
  questions: prefs.joinGradescopeQuestions ?? true,
});

export const toPart = (i: Pick<Item, "id" | "title" | "url" | "dueAt" | "canonicalDueAt">, submitted: boolean): ItemPart => ({
  id: i.id,
  title: i.title,
  url: i.url,
  submitted,
  dueAt: i.dueAt ?? i.canonicalDueAt ?? "",
  label: null, // set by withParts, which sees all of them
});

export const sortParts = (parts: readonly ItemPart[]) => [...parts].sort((a, b) => a.dueAt.localeCompare(b.dueAt) || a.title.localeCompare(b.title, undefined, { numeric: true }));

/** A card with its parts: the deadline follows Gradescope, where the homework is handed in. */
export function withParts<T extends Item>(base: T, parts: readonly ItemPart[]): T {
  if (parts.length === 0) return base;
  const sorted = sortParts(parts);
  const labels = partLabels(sorted.map((p) => p.title));
  return { ...base, parts: sorted.map((p, i) => ({ ...p, label: labels?.[i] ?? null })), dueAt: mergedDueAt(parts) ?? base.dueAt, extended: false };
}

// ---- Titles ----

const QUESTION_RE = /(?:(?<![a-z])(?:question|q|problem|part|exercise|ex)|(?<![א-ת])(?:שאלה|ש["״'׳]|חלק|סעיף|תרגיל))[\s.:#_-]*0*(\d{1,2}[a-z]?(?![a-z\d])|[a-z](?![a-z\d])|[א-ת](?![א-ת]))/i;

/** Where a title names a question, outside the words that name its homework ("Exercise 3 Question 2"). */
function questionMatch(title: string) {
  const hw = homeworkMatch(title);
  const masked = hw ? title.slice(0, hw.index) + "|".repeat(hw[0].length) + title.slice(hw.index + hw[0].length) : title;
  const q = QUESTION_RE.exec(masked);
  return q ? { label: q[1]!, start: q.index, end: q.index + q[0].length, afterHomework: hw !== null && hw.index < q.index } : null;
}

/** "1", "2a"…, or null unless every title names a different question. */
export function partLabels(titles: readonly string[]): string[] | null {
  const labels = titles.map((t) => questionMatch(t)?.label.toLowerCase() ?? null);
  return labels.every((l) => l !== null) && new Set(labels).size === labels.length ? (labels as string[]) : null;
}

const trimTitle = (s: string) => s.replace(/^[\s\-–—:,.|_#()[\]]+|[\s\-–—:,.|_#()[\]]+$/g, "");

/** What the joined card is called: "HW 3 Q1" and "HW 3 Q2" are "HW 3". The first title when nothing shorter fits. */
export function groupTitle(titles: readonly string[]): string {
  const first = titles[0] ?? "";
  const key = homeworkKey(first);
  const sameHomework = (s: string) => {
    const k = homeworkKey(s);
    return k !== null && k.number === key?.number && k.kind === key.kind;
  };
  const q = questionMatch(first);
  if (q) {
    const rest = trimTitle(q.afterHomework ? first.slice(0, q.start) : first.slice(q.end));
    if (sameHomework(rest)) return rest;
  }
  let n = 0;
  while (n < first.length && titles.every((t) => t[n] === first[n])) n++;
  // Not in the middle of a word.
  if (titles.some((t) => /[\p{L}\d]/u.test(t[n] ?? ""))) while (n > 0 && /[\p{L}\d]/u.test(first[n - 1]!)) n--;
  const prefix = trimTitle(first.slice(0, n));
  return sameHomework(prefix) ? prefix : first;
}

// ---- Joining the questions of one homework ----

export interface Question {
  id: string;
  courseId: string;
  title: string;
  /** The deadline Gradescope shows, not a personal one. */
  dueAt: string;
  externalId: string | null;
  firstSeenAt: string;
}

/**
 * Questions of the same homework: same course on both sites, same homework number, same dry/wet
 * and the very same deadline. Each group is led by the question seen first, whose id the card
 * uses, so a question added later doesn't move the card's notes and plans.
 */
export function joinQuestions<T extends Question>(questions: readonly T[]): T[][] {
  const groups = new Map<string, T[]>();
  for (const q of questions) {
    const hw = homeworkKey(q.title);
    if (!hw) continue;
    const gsCourse = /^gs:(\d+):/.exec(q.externalId ?? "")?.[1] ?? "";
    const key = [q.courseId, gsCourse, hw.number, hw.kind, Date.parse(q.dueAt)].join("|");
    groups.set(key, [...(groups.get(key) ?? []), q]);
  }
  return [...groups.values()]
    .filter((g) => g.length > 1)
    .map((g) => g.sort((a, b) => Date.parse(a.firstSeenAt) - Date.parse(b.firstSeenAt) || (a.externalId ?? "").localeCompare(b.externalId ?? "", undefined, { numeric: true }) || a.id.localeCompare(b.id)));
}

/** One status for the joined card, from each question's own. Ignored questions don't count unless all are. */
export function groupState(states: readonly StateValues[]): StateValues {
  const counted = states.filter((s) => s.status !== IGNORED);
  if (counted.length === 0) return { status: IGNORED, progress: Math.min(...states.map((s) => s.progress)) };
  const open = counted.filter((s) => isOpen(s.status));
  if (open.length === 0) return { status: "submitted", progress: 100 };
  const share = Math.floor((100 * (counted.length - open.length)) / counted.length);
  const active = open.find((s) => s.status !== "not_started");
  if (active) return { status: active.status, progress: active.progress || share };
  return { status: share > 0 ? "in_progress" : "not_started", progress: share };
}

/** The card for a group: its first question's, with everyone's status, version and planned time. */
export function joinedItem<T extends Item>(lead: T, members: readonly Item[], submitted: (id: string) => boolean): T {
  const parts = members.map((m) => toPart(m, submitted(m.id)));
  return withParts(
    {
      ...lead,
      title: groupTitle(sortParts(parts).map((p) => p.title)),
      ...groupState(members),
      version: members.reduce((n, m) => n + m.version, 0), // changes whenever any of them does
      isNew: members.some((m) => m.isNew),
      movedAt: members.find((m) => m.movedAt)?.movedAt ?? null,
      plannedMinutes: members.reduce((n, m) => n + m.plannedMinutes, 0),
    },
    parts,
  );
}

// ---- The list ----

/**
 * The cards to show. A Gradescope assignment the student's own account didn't report is left
 * out; one that belongs to a Moodle card on the list folds into it; questions of one homework
 * join; the rest stay as they are. The settings turn either kind of joining off.
 */
export function foldParts(items: readonly Item[], rows: readonly PartRow[], settings: JoinSettings): Item[] {
  const row = new Map(rows.map((r) => [r.assignmentId, r]));
  const bases = new Set(settings.twins ? items.filter((i) => i.source === "moodle" && !i.removed).map((i) => i.id) : []);
  const parts = new Map<string, Item[]>();
  const cards: Item[] = [];
  const free: Array<Question & { item: Item }> = [];
  for (const i of items) {
    if (i.source !== "gradescope") {
      cards.push(i);
      continue;
    }
    const r = row.get(i.id);
    if (!r) continue;
    if (r.baseId && bases.has(r.baseId)) {
      if (!i.removed) parts.set(r.baseId, [...(parts.get(r.baseId) ?? []), i]);
      continue;
    }
    cards.push(i);
    if (settings.questions && !i.removed && i.course && i.canonicalDueAt && !isSeparated(r)) {
      free.push({ id: i.id, courseId: i.course.id, title: i.title, dueAt: i.canonicalDueAt, externalId: r.externalId, firstSeenAt: r.firstSeenAt, item: i });
    }
  }
  const groups = joinQuestions(free);
  const led = new Map(groups.map((g) => [g[0]!.id, g.map((q) => q.item)]));
  const hidden = new Set(groups.flatMap((g) => g.slice(1).map((q) => q.id)));
  const isIn = (id: string) => row.get(id)?.submitted ?? false;
  return cards
    .filter((c) => !hidden.has(c.id))
    .map((c) => {
      const group = led.get(c.id);
      if (group) return joinedItem(c, group, isIn);
      const own = parts.get(c.id);
      if (!own) return c;
      // Time planned on a part before it was merged still counts for the homework.
      const planned = own.reduce((n, p) => n + p.plannedMinutes, c.plannedMinutes);
      return withParts({ ...c, plannedMinutes: planned }, own.map((p) => toPart(p, isIn(p.id))));
    });
}

/** Separated by hand from its Moodle homework or its fellow questions: it stays a card of its own. */
export const isSeparated = (r: Pick<PartRow, "manual" | "baseId">) => r.manual && r.baseId === null;
