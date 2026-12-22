import { describe, expect, it } from "vitest";
import { buildMidterms, midtermEvents, midtermTimes } from "@/shared/domain/course-exams";

describe("buildMidterms", () => {
  it("reads dates with and without hours, and ignores finals", () => {
    expect(buildMidterms({ "בוחן מועד א": "22-12-2026 18:30 - 20:30", "בוחן מועד ג": "04-01-2027", "מועד א": "05-02-2027" })).toEqual([
      { label: "בוחן מועד א'", date: "2026-12-22", start: "18:30", end: "20:30" },
      { label: "בוחן מועד ג'", date: "2027-01-04", start: null, end: null },
    ]);
  });

  it("reads several entries once each and skips malformed ones", () => {
    const raw = "18-12-2026 9:00 - 11:00\n\n18-12-2026 09:00 - 11:00\n\n31-02-2027\n\nsoon\n\n19-12-2026 12:00 - 10:00";
    expect(buildMidterms({ "בוחן מועד א": raw, "בוחן מועד ב": 7 })).toEqual([
      { label: "בוחן מועד א'", date: "2026-12-18", start: "09:00", end: "11:00" },
      { label: "בוחן מועד א'", date: "2026-12-19", start: null, end: null },
    ]);
  });
});

describe("midtermTimes", () => {
  const at = (date: string, start: string | null, end: string | null) => midtermTimes({ label: "x", date, start, end });

  it("uses Jerusalem time in winter and summer", () => {
    expect(at("2026-12-22", "18:30", "20:30").start.toISOString()).toBe("2026-12-22T16:30:00.000Z");
    expect(at("2027-05-30", "18:30", "20:30").end.toISOString()).toBe("2027-05-30T17:30:00.000Z");
  });

  it("is all day without hours", () => {
    const t = at("2027-01-31", null, null);
    expect([t.allDay, t.start.toISOString(), t.end.toISOString()]).toEqual([true, "2027-01-30T22:00:00.000Z", "2027-01-31T22:00:00.000Z"]);
  });
});

describe("midtermEvents", () => {
  const midterms = buildMidterms({ "בוחן מועד א": "22-12-2026 18:30 - 20:30" });
  const course = (id: string, hidden = false) => ({ id, nameHe: `קורס ${id}`, colorIndex: 2, hidden });
  const range = { from: new Date("2026-12-20T00:00:00Z"), to: new Date("2026-12-27T00:00:00Z") };

  it("shows only the student's own courses, without hidden ones", () => {
    const rows = ["mine", "hidden", "other"].map((id) => ({ id, midterms }));
    const events = midtermEvents([course("mine"), course("hidden", true)], rows, range);
    expect(events.map((e) => [e.courseId, e.title])).toEqual([["mine", "בוחן אמצע - קורס mine"]]);
  });

  it("names the moed only when the course has more than one", () => {
    const two = buildMidterms({ "בוחן מועד א": "22-12-2026 18:30 - 20:30", "בוחן מועד ב": "11-02-2027" });
    expect(midtermEvents([course("a")], [{ id: "a", midterms: two }], range).map((e) => e.title)).toEqual(["בוחן אמצע (מועד א') - קורס a"]);
  });

  it("keeps to the range and survives unexpected data", () => {
    const later = { from: range.to, to: new Date("2027-01-03T00:00:00Z") };
    expect(midtermEvents([course("a")], [{ id: "a", midterms }], later)).toEqual([]);
    expect(midtermEvents([course("a")], [{ id: "a", midterms: [null, { label: 1 }, { label: "x", date: "bad" }] }], range)).toEqual([]);
    expect(midtermEvents([course("a")], [{ id: "a", midterms: {} }], range)).toEqual([]);
  });
});
