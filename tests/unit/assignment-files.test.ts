import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CourseItem } from "@/shared/domain/moodle-files";

const moodle = vi.hoisted(() => ({ findActivities: vi.fn(), readAssigns: vi.fn(), courseItems: vi.fn(), itemFiles: vi.fn() }));
const saved = vi.hoisted(() => ({ rows: [] as Array<{ assignment_id: string; files: unknown[] }>, choices: [] as Array<{ assignment_id: string; module_ids: number[] }> }));
vi.mock("server-only", () => ({}));
vi.mock("@/server/env", () => ({ env: () => ({}), isDev: () => true }));
vi.mock("@/server/ingest/moodle-homework", () => moodle);
vi.mock("@/server/db/admin", () => ({
  adminDb: () => ({
    from: (table: string) =>
      table === "assignment_file_choices"
        ? { select: () => ({ eq: () => ({ in: async () => ({ data: saved.choices, error: null }) }) }) }
        : { upsert: async (rows: typeof saved.rows) => (saved.rows.push(...rows), { error: null }) },
  }),
}));

import { findFiles, pickItems, toLookUp } from "@/server/ingest/assignment-files";
import { FeedFetchError } from "@/server/ingest/fetcher";
import type { WsContext } from "@/server/ingest/moodle-ws";

const HOST = "https://moodle26.technion.ac.il";
const ctx = { wwwroot: new URL(HOST), token: "t", allowList: {}, allowDevFixtures: false } as WsContext;
const item = (id: number, name: string, over: Partial<CourseItem> = {}): CourseItem => ({ id, name, module: "resource", instance: id, section: "HW", visible: true, ...over }) as CourseItem;
const hw = item(1, "גיליון 1", { module: "assign", instance: 51 });
const sheet = item(2, "גיליון 1 שאלות");
const url = (n: string) => `${HOST}/webservice/pluginfile.php/9/mod_resource/content/0/${n}`;
const activity = { module: "assign", instance: 51, courseId: 7 };

beforeEach(() => {
  vi.resetAllMocks();
  saved.rows = [];
  saved.choices = [];
  moodle.findActivities.mockResolvedValue(new Map([["10", activity]]));
  moodle.readAssigns.mockResolvedValue(new Map([[51, { cmid: 1, attached: [] }]]));
  moodle.courseItems.mockResolvedValue([hw, sheet]);
  moodle.itemFiles.mockResolvedValue([{ name: "q.pdf", size: 5, url: url("q.pdf") }]);
});

describe("which items hold the files", () => {
  it("takes the student's pick, also when it is none", () => {
    expect(pickItems(activity, 1, [2], [hw, sheet])).toEqual({ origin: "chosen", items: [sheet] });
    expect(pickItems(activity, 0, [], [hw, sheet])).toEqual({ origin: "chosen", items: [] });
  });
  it("goes back to a match when the picked item is gone", () => {
    expect(pickItems(activity, 0, [99], [hw, sheet])).toEqual({ origin: "found", items: [sheet] });
  });
  it("doesn't guess when Moodle has files on the assignment itself", () => {
    expect(pickItems(activity, 1, null, [hw, sheet]).items).toEqual([]);
  });
});

describe("which homework is looked up", () => {
  const NOW = 1_800_000_000_000;
  const HOUR = 3_600_000;
  const t = (id: string, days: number) => ({ id, eventId: id, due: NOW + days * 24 * HOUR });
  const list = [t("old", -60), t("late", -2), t("far", 40), t("next", 1)];
  const ids = (seen: Array<[string, number]>, mode: "missing" | "stale" | "all") => toLookUp(list, new Map(seen), mode, NOW).map((x) => x.id);
  it("takes everything without a list, what is due next first", () => {
    for (const mode of ["missing", "stale", "all"] as const) expect(ids([], mode)).toEqual(["next", "far", "late", "old"]);
  });
  it("looks again only at current homework, after a few hours or when asked", () => {
    const seen: Array<[string, number]> = [["old", 0], ["late", NOW - 7 * HOUR], ["far", NOW - HOUR], ["next", NOW - HOUR]];
    expect(ids(seen, "missing")).toEqual([]);
    expect(ids(seen, "stale")).toEqual(["late"]);
    expect(ids(seen, "all")).toEqual(["next", "far", "late"]);
  });
});

describe("the lists a sync saves", () => {
  it("saves what it found, and an empty list for an assignment Moodle no longer has", async () => {
    const found = await findFiles(ctx, "feed", "me", [{ id: "a", eventId: "10" }, { id: "gone", eventId: "11" }]);
    expect([...found.keys()].sort()).toEqual(["a", "gone"]);
    expect(saved.rows).toEqual([expect.objectContaining({ assignment_id: "gone", course_url: "", files: [] }), expect.objectContaining({ user_id: "me", assignment_id: "a", feed_id: "feed", course_url: `${HOST}/course/view.php?id=7`, files: [{ item: 2, name: "q.pdf", size: 5, url: url("q.pdf"), origin: "found" }] })]);
  });
  it("never saves an address outside the student's Moodle files", async () => {
    moodle.itemFiles.mockResolvedValue([{ name: "x", size: 1, url: "https://evil.example/webservice/pluginfile.php/x" }, { name: "y", size: 1, url: `${HOST}/login/index.php` }]);
    await findFiles(ctx, "feed", "me", [{ id: "a", eventId: "10" }]);
    expect(saved.rows[0]!.files).toEqual([]);
  });
  it("doesn't read the course page when the files are on the assignment", async () => {
    moodle.readAssigns.mockResolvedValue(new Map([[51, { cmid: 1, attached: [{ name: "a.pdf", size: 1, url: url("a.pdf") }] }]]));
    const found = await findFiles(ctx, "feed", "me", [{ id: "a", eventId: "10" }]);
    expect(found.get("a")!.files).toEqual([{ item: 1, name: "a.pdf", size: 1, url: url("a.pdf"), origin: "attached" }]);
    expect(moodle.courseItems).not.toHaveBeenCalled();
  });
  it("keeps the other courses when one can't be read, but reports it for a single one", async () => {
    moodle.findActivities.mockResolvedValue(new Map([["10", activity], ["20", { ...activity, courseId: 8 }]]));
    moodle.courseItems.mockImplementation(async (_: unknown, course: number) => {
      if (course === 8) throw new FeedFetchError("upstream", "no");
      return [hw, sheet];
    });
    const both = [{ id: "a", eventId: "10" }, { id: "b", eventId: "20" }];
    expect([...(await findFiles(ctx, "feed", "me", both)).keys()]).toEqual(["a"]);
    moodle.findActivities.mockResolvedValue(new Map([["20", { ...activity, courseId: 8 }]]));
    await expect(findFiles(ctx, "feed", "me", [both[1]!])).rejects.toThrow("no");
  });
  it("starts nothing after the time is up", async () => {
    expect((await findFiles(ctx, "feed", "me", [{ id: "a", eventId: "10" }], Date.now() - 1)).size).toBe(0);
    expect(saved.rows).toEqual([]);
  });
});
