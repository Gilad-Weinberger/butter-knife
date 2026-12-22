import { describe, expect, it } from "vitest";
import { PartOfBody } from "@/shared/contracts/gradescope";
import type { Item } from "@/shared/contracts/planning";
import { foldParts, groupState, groupTitle, joinSettings, partLabels, type PartRow } from "@/shared/domain/item-parts";

const DUE = "2026-12-24T21:59:00Z";
const course = { id: "c1", number: "234114", nameHe: "מבוא", nameEn: null, colorIndex: 1 };
const gs = (id: string, title: string, over: Partial<Item> = {}): Item => ({
  kind: "assignment", id, title, course, source: "gradescope", dueAt: DUE, canonicalDueAt: DUE, extended: false, opensAt: null, url: `https://x.example/${id}`,
  status: "not_started", progress: 0, progressSynced: false, successRate: null, version: 1, isNew: false, movedAt: null, removed: false, plannedMinutes: 0, estimateHours: null, parts: [], ...over,
});
const moodle = (id: string, title: string) => gs(id, title, { source: "moodle" });
const row = (assignmentId: string, over: Partial<PartRow> = {}): PartRow => ({ assignmentId, baseId: null, submitted: false, manual: false, externalId: `gs:7:${assignmentId}`, firstSeenAt: "2026-12-01T00:00:00Z", ...over });
const on = { twins: true, questions: true };
const ids = (items: Item[]) => items.map((i) => [i.id, i.parts.map((p) => p.id)]);

describe("joining questions", () => {
  const q = (n: number, over: Partial<Item> = {}) => gs(`${n}`, `HW 3 Q${n}`, over);
  it("makes one card of a homework's questions", () => {
    const out = foldParts([q(2, { plannedMinutes: 60, version: 4 }), q(10), q(1, { status: "submitted", progress: 100 })], [row("1", { submitted: true }), row("2"), row("10")], on);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ id: "1", title: "HW 3", status: "in_progress", progress: 33, version: 6, plannedMinutes: 60, dueAt: DUE });
    expect(out[0]!.parts.map((p) => [p.label, p.submitted])).toEqual([["1", true], ["2", false], ["10", false]]);
  });
  it.each([
    ["another homework", gs("b", "HW 4 Q2"), {}],
    ["dry and wet", gs("b", "HW 3 wet Q2"), {}],
    ["another deadline", gs("b", "HW 3 Q2", { canonicalDueAt: "2026-12-25T21:59:00Z" }), {}],
    ["another course", gs("b", "HW 3 Q2", { course: { ...course, id: "c2" } }), {}],
    ["another Gradescope course", gs("b", "HW 3 Q2"), { externalId: "gs:8:b" }],
    ["no homework number", gs("b", "Q2"), {}],
    ["a removed question", gs("b", "HW 3 Q2", { removed: true }), {}],
    ["a separated question", gs("b", "HW 3 Q2"), { manual: true }],
  ])("keeps apart: %s", (_, other, r) => {
    expect(foldParts([gs("a", "HW 3 Q1"), other], [row("a"), row("b", r)], on)).toHaveLength(2);
  });
  it("keeps the same lead when a question is added later", () => {
    const rows = [row("1", { firstSeenAt: "2026-12-05T00:00:00Z" }), row("2"), row("3")];
    expect(foldParts([q(1), q(2), q(3)], rows, on)[0]!.id).toBe("2");
  });
});

describe("the two switches", () => {
  const items = [moodle("m", "תרגיל בית 3"), gs("a", "HW 3 Q1"), gs("b", "HW 3 Q2")];
  const rows = [row("a", { baseId: "m" }), row("b", { baseId: "m" })];
  it.each([
    [true, true, [["m", ["a", "b"]]]],
    [true, false, [["m", ["a", "b"]]]],
    [false, true, [["m", []], ["a", ["a", "b"]]]],
    [false, false, [["m", []], ["a", []], ["b", []]]],
  ])("twins %s, questions %s", (twins, questions, expected) => expect(ids(foldParts(items, rows, { twins, questions }))).toEqual(expected));
  it("are on until turned off", () => {
    expect(joinSettings({})).toEqual(on);
    expect(joinSettings({ joinMoodleTwins: false })).toEqual({ twins: false, questions: true });
  });
});

describe("titles", () => {
  it.each([
    [["HW 3 Q1", "HW 3 Q2"], "HW 3", ["1", "2"]],
    [["HW3 - Question 1: Sorting", "HW3 - Question 2: Graphs"], "HW3", ["1", "2"]],
    [["תרגיל בית 3 - שאלה 1", "תרגיל בית 3 - שאלה 2"], "תרגיל בית 3", ["1", "2"]],
    [["תרגיל 5 שאלה 1", "תרגיל 5 שאלה 2"], "תרגיל 5", ["1", "2"]],
    [["Exercise 1 (HW 3)", "Exercise 2 (HW 3)"], "HW 3", ["1", "2"]],
    [["hw03q1", "hw03q2"], "hw03", ["1", "2"]],
    [["HW 3 part a", "HW 3 part b"], "HW 3", ["a", "b"]],
    [["HW 3 - Sorting", "HW 3 - Graphs"], "HW 3", null],
    [["HW 2 wet Q1", "HW 2 wet Q2"], "HW 2 wet", ["1", "2"]],
    [["HW 3 Q1", "HW 3 Q1"], "HW 3", null],
  ])("%j", (titles, title, labels) => {
    expect(groupTitle(titles)).toBe(title);
    expect(partLabels(titles)).toEqual(labels);
  });
});

describe("groupState", () => {
  const s = (status: Item["status"], progress = 0) => ({ status, progress });
  it.each([
    [[s("not_started"), s("not_started")], s("not_started")],
    [[s("submitted", 100), s("not_started")], s("in_progress", 50)],
    [[s("submitted", 100), s("stuck", 20)], s("stuck", 20)],
    [[s("submitted", 100), s("submitted", 100)], s("submitted", 100)],
    [[s("submitted", 100), s("ignored")], s("submitted", 100)],
    [[s("ignored"), s("ignored", 100)], s("ignored")],
  ])("%j", (states, joined) => expect(groupState(states)).toEqual(joined));
});

it("part-of takes a Moodle id, null or auto", () => {
  expect(PartOfBody.safeParse({ baseId: "auto" }).success).toBe(true);
  expect(PartOfBody.safeParse({ baseId: null }).success).toBe(true);
  expect(PartOfBody.safeParse({ baseId: "other" }).success).toBe(false);
});
