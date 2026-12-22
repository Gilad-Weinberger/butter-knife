import { describe, expect, it, vi } from "vitest";
import type { Item } from "@/shared/contracts/planning";
import { primaryLink } from "@/shared/domain/item-link";
import { foldParts } from "@/shared/domain/item-parts";

vi.mock("@/server/db/admin", () => ({ adminDb: () => ({}) }));
vi.mock("@/server/ingest/run", () => ({ semesterWindow: async () => ({}) }));
const { submittedCounts, toGradescopeItems } = await import("@/server/ingest/gradescope");

const item = (id: string, over: Partial<Item> = {}): Item => ({
  kind: "assignment", id, title: id, course: null, source: "moodle", dueAt: "2026-12-20T10:00:00Z", canonicalDueAt: "2026-12-20T10:00:00Z", extended: false,
  opensAt: null, url: `https://x.example/${id}`, status: "not_started", progress: 0, progressSynced: false, successRate: null, version: 1, isNew: false, movedAt: null,
  removed: false, plannedMinutes: 0, estimateHours: null, parts: [], ...over,
});
const gs = (id: string, over: Partial<Item> = {}) => item(id, { source: "gradescope", ...over });

describe("toGradescopeItems", () => {
  const a = (id: string, dueAt: string) => ({ id, title: "HW 1", opensAt: null, dueAt, submitted: false });
  const window = { from: new Date("2026-10-18T00:00:00Z"), to: new Date("2027-01-31T00:00:00Z") };
  const body = { semester: "202601", courses: [{ id: "7", shortName: "234114", fullName: "Intro", term: null, assignments: [a("1", "2026-12-22T23:59:00+02:00"), a("2", "2026-05-01T10:00:00Z"), a("3", "2027-02-20T10:00:00Z")] }] };
  it("builds ids and links, and keeps dates inside the semester (plus the exam period)", () => {
    const items = toGradescopeItems(body, new Map([["7", "234114"]]), window);
    expect(items.map((i) => i.external_id)).toEqual(["gs:7:1", "gs:7:3"]);
    expect(items[0]).toMatchObject({ course_number: "234114", source: "gradescope", url: "https://www.gradescope.com/courses/7/assignments/1", due_at: "2026-12-22T21:59:00.000Z" });
  });
  it("drops courses the server didn't match", () => {
    expect(toGradescopeItems(body, new Map(), window)).toEqual([]);
  });
});

describe("submittedCounts", () => {
  const row = (assignment_id: string, base_id: string | null, submitted: boolean) => ({ assignment_id, base_id, origin: "auto", submitted });
  it("counts each part, and its Moodle assignment by how many are in", () => {
    expect(submittedCounts([row("a", "m", true), row("b", "m", false), row("c", null, true)])).toEqual([
      { assignment_id: "a", submitted: 1, total: 1 },
      { assignment_id: "b", submitted: 0, total: 1 },
      { assignment_id: "c", submitted: 1, total: 1 },
      { assignment_id: "m", submitted: 1, total: 2 },
    ]);
  });
  it("resets a Moodle assignment that lost its last part, not one that still has some", () => {
    expect(submittedCounts([row("a", "m", true)], ["m", "old"]).slice(1)).toEqual([
      { assignment_id: "m", submitted: 1, total: 1 },
      { assignment_id: "old", submitted: 0, total: 1 },
    ]);
  });
});

describe("foldParts", () => {
  const row = (assignmentId: string, baseId: string | null, submitted = false) => ({ assignmentId, baseId, submitted, manual: false, externalId: `gs:7:${assignmentId}`, firstSeenAt: "2026-12-01T00:00:00Z" });
  const on = { twins: true, questions: true };
  it("folds parts into their Moodle card, with the next deadline", () => {
    const out = foldParts(
      [item("m", { plannedMinutes: 30 }), gs("q2", { dueAt: "2026-12-21T10:00:00Z", plannedMinutes: 60 }), gs("q1", { dueAt: "2026-12-19T10:00:00Z" })],
      [row("q1", "m", true), row("q2", "m")],
      on,
    );
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ id: "m", dueAt: "2026-12-21T10:00:00Z", canonicalDueAt: "2026-12-20T10:00:00Z", plannedMinutes: 90 });
    expect(out[0]!.parts.map((p) => [p.id, p.submitted])).toEqual([["q1", true], ["q2", false]]);
  });
  it("hides what only a classmate's account reported", () => {
    expect(foldParts([gs("theirs")], [], on)).toEqual([]);
  });
  it("shows parts on their own when the Moodle card isn't there", () => {
    expect(foldParts([gs("q1")], [row("q1", "m")], on).map((i) => i.id)).toEqual(["q1"]);
    expect(foldParts([item("m", { removed: true }), gs("q1")], [row("q1", "m")], on).map((i) => i.id)).toEqual(["m", "q1"]);
  });
  it("drops a removed part", () => {
    expect(foldParts([item("m"), gs("q1", { removed: true })], [row("q1", "m")], on)[0]!.parts).toEqual([]);
  });
});

describe("primaryLink", () => {
  const part = (id: string) => ({ id, title: id, url: `https://www.gradescope.com/${id}`, submitted: false, dueAt: "", label: null });
  it("opens the one Gradescope assignment, else the item's own page", () => {
    expect(primaryLink(item("m", { parts: [part("a")] }))).toEqual({ url: "https://www.gradescope.com/a", site: "gradescope" });
    expect(primaryLink(item("m", { parts: [part("a"), part("b")] }))?.site).toBe("moodle");
    expect(primaryLink(gs("g"))?.site).toBe("gradescope");
    expect(primaryLink(gs("g", { parts: [part("a"), part("b")] }))).toBeNull(); // joined questions share no page
  });
  it("opens grades.cs homework at its link, or at the site when it has none", () => {
    expect(primaryLink(item("p", { source: "grpp" }))).toEqual({ url: "https://x.example/p", site: "grpp" });
    expect(primaryLink(item("p", { source: "grpp", url: null }))).toEqual({ url: "https://grades.cs.technion.ac.il/", site: "grpp" });
    expect(primaryLink(item("t", { source: "task", url: null }))).toBeNull();
  });
});
