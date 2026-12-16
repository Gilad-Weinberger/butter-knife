import { describe, expect, it } from "vitest";
import { describeDue, formatMinutes } from "@/lib/format";

const now = new Date(2026, 11, 16, 10, 0); // Wed 16 Dec 2026, 10:00 local
const at = (d: number, h = 23, m = 59) => new Date(2026, 11, d, h, m).toISOString();

describe("describeDue", () => {
  it("uses today / tomorrow / yesterday", () => {
    expect(describeDue(at(16), "en", now).text).toMatch(/^Today/);
    expect(describeDue(at(17), "en", now).text).toMatch(/^Tomorrow/);
    expect(describeDue(at(15), "en", now)).toMatchObject({ tone: "overdue" });
  });
  it("names the weekday only for the coming week", () => {
    expect(describeDue(at(19), "en", now).text).toMatch(/^Saturday/);
    // A past date within the week must not look like an upcoming weekday.
    expect(describeDue(at(14), "en", now).text).toBe("2 days ago");
  });
  it("marks items due within 48 h as soon", () => {
    expect(describeDue(at(17), "en", now).tone).toBe("soon");
    expect(describeDue(at(25), "en", now).tone).toBe("normal");
  });
  it("is empty without a date", () => {
    expect(describeDue(null, "en", now)).toEqual({ text: "", tone: "none" });
  });
});

describe("formatMinutes", () => {
  it("formats in both languages", () => {
    expect(formatMinutes(90, "en")).toBe("1h 30m");
    expect(formatMinutes(120, "he")).toBe("2 ש׳");
    expect(formatMinutes(45, "he")).toBe("45 ד׳");
  });
});
