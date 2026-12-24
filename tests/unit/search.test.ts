import { describe, expect, it } from "vitest";
import type { Item } from "@/shared/contracts/planning";
import { DUE_SOON, MAX_RESULTS, matchesText, normalizeText, searchItems } from "@/shared/domain/search";

const now = Date.parse("2026-11-10T08:00:00Z");
const day = 86_400_000;
let seq = 0;
const item = (title: string, over: Partial<Item> = {}): Item => ({
  kind: "assignment", id: `00000000-0000-4000-8000-${String(++seq).padStart(12, "0")}`, title,
  course: { id: "c", number: "104031", nameHe: "חשבון אינפיניטסימלי 1מ'", nameEn: "Calculus 1M", colorIndex: 1 },
  source: "moodle", dueAt: new Date(now + day).toISOString(), canonicalDueAt: null, extended: false, opensAt: null, url: null, status: "not_started",
  progress: 0, progressSynced: false, successRate: null, version: 0, isNew: false, movedAt: null, removed: false, plannedMinutes: 0, estimateHours: null, parts: [], ...over,
});
const titles = (xs: Item[]) => xs.map((i) => i.title);

describe("normalizeText", () => {
  it("ignores quotes of every kind, vowel marks, case and extra spaces", () => {
    for (const s of ['חדו"א', "חדו״א", "חדוא", "חֶדְוָא", " חדו'א "]) expect(normalizeText(s)).toBe("חדוא");
    expect(normalizeText("  HW   1 ")).toBe("hw 1");
  });
});

describe("matchesText", () => {
  const i = item("תרגיל בית 3");
  it("wants every word, in any order, in the title or the course", () => {
    expect(matchesText(i, "3 תרגיל")).toBe(true);
    expect(matchesText(i, "calculus בית")).toBe(true);
    expect(matchesText(i, "104031 3")).toBe(true);
    expect(matchesText(i, "תרגיל 4")).toBe(false);
  });
  it("reads a short number as a homework number", () => {
    expect(matchesText(i, "1")).toBe(true); // the course is called "1מ'"
    expect(matchesText(i, "10")).toBe(false);
    expect(matchesText(item("HW 13"), "3")).toBe(false);
    expect(matchesText(item("HW13"), "13")).toBe(true);
  });
  it("handles an item without a course", () => {
    expect(matchesText(item("Groceries", { course: null }), "104031")).toBe(false);
  });
});

describe("searchItems", () => {
  it("orders open by due date, then no date, done, removed, ignored", () => {
    const list = [
      item("x ignored", { status: "ignored" }),
      item("x done old", { status: "submitted", dueAt: new Date(now - 9 * day).toISOString() }),
      item("x done new", { status: "submitted", dueAt: new Date(now - day).toISOString() }),
      item("x undated", { dueAt: null }),
      item("x removed", { removed: true }),
      item("x later", { dueAt: new Date(now + 5 * day).toISOString() }),
      item("x overdue", { dueAt: new Date(now - day).toISOString() }),
    ];
    expect(titles(searchItems(list, "x", now))).toEqual(["x overdue", "x later", "x undated", "x done new", "x done old", "x removed", "x ignored"]);
  });
  it("shows what's due next before anything is typed", () => {
    const list = [item("past", { dueAt: new Date(now - day).toISOString() }), item("done", { status: "submitted" }), ...Array.from({ length: 12 }, (_, n) => item(`n${n}`))];
    const out = searchItems(list, "  ", now);
    expect(out).toHaveLength(DUE_SOON);
    expect(titles(out)).not.toContain("past");
  });
  it("caps the results and leaves the input alone", () => {
    const list = Array.from({ length: 80 }, () => item("same"));
    const before = [...list];
    expect(searchItems(list, "same", now)).toHaveLength(MAX_RESULTS);
    expect(list).toEqual(before);
  });
});
