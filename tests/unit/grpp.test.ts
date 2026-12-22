import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { renderTemplate } from "@/dev/fixture-server/render";
import { grppCourseUrl } from "@/shared/domain/item-link";
import { checkFeedUrl, grppCalendarUrl, maskFeedUrl } from "@/server/ingest/feed-url";
import { GrppPasswordExpiredError, assertGrppNotExpired, grppPending, parseGrppEvents } from "@/server/ingest/grpp";
import { parseIcs } from "@/server/ingest/ics";

const FIX = path.resolve(__dirname, "../fixtures/ics");
const NOW = new Date("2026-12-16T10:00:00Z"); // Wednesday, 12:00 in Jerusalem
const WINDOW = { from: new Date("2026-10-28T00:00:00Z"), to: new Date("2027-03-23T23:59:59Z") };
const events = () => parseIcs(renderTemplate(readFileSync(path.join(FIX, "grpp.ics.tmpl"), "utf8"), NOW), WINDOW);

describe("GR++ mapping", () => {
  it("turns homework into assignments with a stable course:HW id", () => {
    const r = parseGrppEvents(events());
    expect(r.items.map((i) => i.external_id).sort()).toEqual(["990114:HW2", "990114:HW3"]);
    const hw3 = r.items.find((i) => i.external_id === "990114:HW3")!;
    expect(hw3).toMatchObject({ source: "grpp", course_number: "990114", title: "HW3", due_at: "2026-12-20T21:55:00.000Z" });
    expect(hw3.description_html).toContain("Wet part");
    expect(r.courses.get("990114")).toBe("בדיקה: מבוא למדעי המחשב");
  });

  it("reads .PHW as a submitted marker, not an assignment", () => {
    const r = parseGrppEvents(events());
    expect(r.submitted).toEqual(["990114:HW2"]);
  });

  it("gives a submitted marker the same id as its homework", () => {
    const r = parseGrppEvents(events());
    const ids = new Set(r.items.map((i) => i.external_id));
    for (const id of r.submitted) expect(ids.has(id)).toBe(true);
  });

  it("lists only homework present in the poll as pending", () => {
    const r = parseGrppEvents(events());
    expect(grppPending(r)).toEqual(["990114:HW3"]);
    expect(grppPending({ items: [], submitted: [] })).toEqual([]);
    // No markers at all (the real export): it says nothing about submission, so nothing is pending.
    expect(grppPending({ items: r.items, submitted: [] })).toEqual([]);
  });

  it("puts date-only homework at 23:59 Jerusalem", () => {
    const hw2 = parseGrppEvents(events()).items.find((i) => i.external_id === "990114:HW2")!;
    expect(hw2.due_at).toBe("2026-12-18T21:59:00.000Z"); // 23:59 in Jerusalem (UTC+2)
  });

  it("drops banned titles and events without a course", () => {
    const r = parseGrppEvents(events());
    expect(r.skippedBanned).toBe(1); // "Exam moed A"
    expect(r.skippedNoCourse).toBe(1); // "Welcome to GR++"
    expect(parseGrppEvents(events(), []).items.some((i) => i.title.includes("Exam"))).toBe(true);
  });

  it("recognizes an expired calendar password", () => {
    expect(() => assertGrppNotExpired("icspasswordexpired")).toThrow(GrppPasswordExpiredError);
    expect(() => assertGrppNotExpired("BEGIN:VCALENDAR\r\nEND:VCALENDAR")).not.toThrow();
  });
});

describe("grppCourseUrl", () => {
  it("opens the course and semester on grades.cs", () => {
    expect(grppCourseUrl("234129", "202601")).toBe("https://grades.cs.technion.ac.il/02340129/202601/");
  });
  it("falls back to the home page", () => {
    for (const [n, s] of [[null, "202601"], ["23412", "202601"], ["234129", "202604"]] as const) expect(grppCourseUrl(n, s)).toBe("https://grades.cs.technion.ac.il/");
  });
});

describe("GR++ links", () => {
  const allow = { grpp: ["^grades\\.cs\\.technion\\.ac\\.il$"] };

  it("builds the link with an encoded password and masks it without the password", () => {
    const url = grppCalendarUrl(" 123456789 ", "p@ss/w rd");
    expect(url).toBe("https://grades.cs.technion.ac.il/cal/123456789/p%40ss%2Fw%20rd");
    const r = checkFeedUrl("grpp", url, allow, { allowDevFixtures: false });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.mask).toBe("grades · uid ••789 · ••••");
      expect(r.value.mask).not.toContain("ss");
    }
    expect(maskFeedUrl("grpp", new URL(url))).not.toContain("123456");
  });

  it("refuses other paths and hosts", () => {
    expect(checkFeedUrl("grpp", "https://grades.cs.technion.ac.il/grades", allow, { allowDevFixtures: false })).toEqual({ ok: false, error: "invalid_feed_url" });
    expect(checkFeedUrl("grpp", "https://grades.cs.technion.ac.il/cal/only-uid", allow, { allowDevFixtures: false }).ok).toBe(false);
    expect(checkFeedUrl("grpp", "https://evil.example/cal/1/2", allow, { allowDevFixtures: false })).toEqual({ ok: false, error: "host_not_allowed" });
  });
});
