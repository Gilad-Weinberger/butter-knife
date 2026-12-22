import { describe, expect, it } from "vitest";
import { compareCards, filterCounts, groupOpen, ignoredItems, matches, recentDone, searchMatches, WEEK_MS } from "@/components/sidebar/sidebar-model";
import { resolveDrag } from "@/components/sidebar/SidebarResizer";
import { clampSidebarWidth, migrateUi, SIDEBAR_COLLAPSE_AT, SIDEBAR_MAX, SIDEBAR_MIN } from "@/lib/stores/ui";
import type { CourseRef, Item } from "@/shared/contracts/planning";

const now = new Date("2026-11-10T08:00:00Z").getTime();
const at = (ms: number) => new Date(ms).toISOString();
const H = 3_600_000;
let seq = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++seq).padStart(12, "0")}`;
const course = (number: string, nameHe = `קורס ${number}`): CourseRef => ({ id: uuid(), number, nameHe, nameEn: `Course ${number}`, colorIndex: 1 });

const item = (over: Partial<Item> = {}): Item => ({
  kind: "assignment",
  id: uuid(),
  title: "HW",
  course: null,
  source: "moodle",
  dueAt: at(now + 48 * H),
  canonicalDueAt: null,
  extended: false,
  opensAt: null,
  url: null,
  status: "not_started",
  progress: 0,
  progressSynced: false,
  successRate: null,
  parts: [],
  version: 1,
  isNew: false,
  movedAt: null,
  removed: false,
  plannedMinutes: 0,
  estimateHours: null,
  ...over,
});

describe("matches", () => {
  it("splits overdue and next 7 days at now, and stops at now + 7 days", () => {
    expect(matches(item({ dueAt: at(now - 1) }), "overdue", now)).toBe(true);
    expect(matches(item({ dueAt: at(now - 1) }), "week", now)).toBe(false);
    expect(matches(item({ dueAt: at(now) }), "overdue", now)).toBe(false);
    expect(matches(item({ dueAt: at(now) }), "week", now)).toBe(true);
    expect(matches(item({ dueAt: at(now + WEEK_MS - 1) }), "week", now)).toBe(true);
    expect(matches(item({ dueAt: at(now + WEEK_MS) }), "week", now)).toBe(false);
    expect(matches(item({ dueAt: null }), "week", now)).toBe(false);
    expect(matches(item({ dueAt: null }), "overdue", now)).toBe(false);
  });

  it("never matches submitted items", () => {
    const done = item({ status: "submitted", dueAt: at(now - H) });
    for (const f of ["all", "overdue", "week", "unplanned", "stuck", "ignored"] as const) expect(matches(done, f, now)).toBe(false);
  });

  it("puts ignored items only under the Ignored filter", () => {
    const ign = item({ status: "ignored", dueAt: at(now - H) });
    for (const f of ["all", "overdue", "week", "unplanned", "stuck"] as const) expect(matches(ign, f, now)).toBe(false);
    expect(matches(ign, "ignored", now)).toBe(true);
    expect(matches(item(), "ignored", now)).toBe(false);
  });

  it("unplanned and stuck", () => {
    expect(matches(item({ plannedMinutes: 0 }), "unplanned", now)).toBe(true);
    expect(matches(item({ plannedMinutes: 30 }), "unplanned", now)).toBe(false);
    expect(matches(item({ status: "stuck" }), "stuck", now)).toBe(true);
    expect(matches(item({ status: "in_progress" }), "stuck", now)).toBe(false);
  });
});

describe("searchMatches", () => {
  it("matches title, both course names and the number, case-insensitively", () => {
    const i = item({ title: "Linked Lists", course: course("234114", "מבוא") });
    expect(searchMatches(i, "linked")).toBe(true);
    expect(searchMatches(i, "מבוא")).toBe(true);
    expect(searchMatches(i, "course 234114")).toBe(true);
    expect(searchMatches(i, "2341")).toBe(true);
    expect(searchMatches(i, "graphs")).toBe(false);
    expect(searchMatches(i, "   ")).toBe(true);
  });
});

describe("filterCounts", () => {
  it("counts open, not-removed items per filter", () => {
    const counts = filterCounts(
      [
        item({ dueAt: at(now - H) }),
        item({ dueAt: at(now + H), status: "stuck", plannedMinutes: 60 }),
        item({ dueAt: at(now + 30 * 24 * H) }),
        item({ status: "submitted" }),
        item({ removed: true, dueAt: at(now - H) }),
        item({ status: "ignored", dueAt: at(now - H) }),
        item({ status: "ignored", removed: true }),
      ],
      now,
    );
    expect(counts).toEqual({ all: 3, overdue: 1, week: 1, unplanned: 2, stuck: 1, ignored: 1 });
  });
});

describe("compareCards", () => {
  it("orders by due date with no due date last, ties by title, removed at the end", () => {
    const list = [
      item({ title: "no due", dueAt: null }),
      item({ title: "removed", dueAt: at(now - 5 * H), removed: true }),
      item({ title: "b", dueAt: at(now + H) }),
      item({ title: "overdue", dueAt: at(now - H) }),
      item({ title: "a", dueAt: at(now + H) }),
    ];
    expect(list.sort((x, y) => compareCards(x, y, "en")).map((i) => i.title)).toEqual(["overdue", "a", "b", "no due", "removed"]);
  });
});

describe("groupOpen", () => {
  const c2 = course("234114");
  const c1 = course("104031");
  const c3 = course("94412");
  const late = item({ course: c1, dueAt: at(now + 100 * H) });
  const soon = item({ course: c2, dueAt: at(now + H) });
  const other = item({ course: c3, dueAt: at(now + 50 * H) });
  const personal = item({ kind: "task", source: "task", course: null, dueAt: at(now - H) });
  const done = item({ course: c1, status: "submitted" });
  const opts = { locale: "en", personalName: "Personal" };

  it("keeps a stable course-number order (numeric), personal last, and skips submitted and ignored items", () => {
    const groups = groupOpen([soon, personal, late, other, done, item({ course: c1, status: "ignored" })], opts);
    expect(groups.map((g) => g.number)).toEqual(["94412", "104031", "234114", null]);
    expect(groups.map((g) => g.name)).toEqual(["Course 94412", "Course 104031", "Course 234114", "Personal"]);
    expect(groups[1]?.items).toEqual([late]);
  });

  it("sorts cards inside a group", () => {
    const a = item({ course: c1, title: "a", dueAt: null });
    const b = item({ course: c1, title: "b", dueAt: at(now - H) });
    expect(groupOpen([a, b], opts)[0]?.items.map((i) => i.title)).toEqual(["b", "a"]);
  });

  it("uses the Hebrew name outside English", () => {
    expect(groupOpen([late], { ...opts, locale: "he" })[0]?.name).toBe("קורס 104031");
  });
});

describe("recentDone", () => {
  it("returns submitted items, latest due first, no due date last, capped by limit", () => {
    const a = item({ title: "a", status: "submitted", dueAt: at(now - 3 * H) });
    const b = item({ title: "b", status: "submitted", dueAt: at(now - H) });
    const c = item({ title: "c", status: "submitted", dueAt: null });
    const open = item({ title: "open" });
    expect(recentDone([a, open, c, b]).map((i) => i.title)).toEqual(["b", "a", "c"]);
    expect(recentDone([a, open, c, b], 2).map((i) => i.title)).toEqual(["b", "a"]);
  });
});

describe("ignoredItems", () => {
  it("lists only ignored items, in card order", () => {
    const a = item({ title: "a", status: "ignored", dueAt: null });
    const b = item({ title: "b", status: "ignored", dueAt: at(now + H) });
    expect(ignoredItems([a, item(), b, item({ status: "submitted" })], "en").map((i) => i.title)).toEqual(["b", "a"]);
  });
});

describe("sidebar resize", () => {
  it("collapses below the threshold and clamps otherwise", () => {
    expect(resolveDrag(SIDEBAR_COLLAPSE_AT - 1)).toEqual({ collapsed: true });
    expect(resolveDrag(SIDEBAR_COLLAPSE_AT)).toEqual({ collapsed: false, width: SIDEBAR_MIN });
    expect(resolveDrag(400)).toEqual({ collapsed: false, width: 400 });
    expect(resolveDrag(10_000)).toEqual({ collapsed: false, width: SIDEBAR_MAX });
    expect(clampSidebarWidth(300.6)).toBe(301);
  });
});

describe("migrateUi", () => {
  it("drops the stored v0 filter and keeps the rest", () => {
    expect(migrateUi({ view: "month", showWeekend: true, filter: "dueSoon", collapsed: { x: true } })).toEqual({ view: "month", showWeekend: true, collapsed: { x: true } });
    expect(migrateUi(null)).toEqual({});
  });
});
