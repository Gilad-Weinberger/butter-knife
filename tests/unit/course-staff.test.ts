import { describe, expect, it } from "vitest";
import { buildStaffMap, staffFor } from "@/shared/domain/course-staff";

describe("buildStaffMap", () => {
  it("keys each lesson by type and number, merging groups that share it", () => {
    const map = buildStaffMap([
      { type: "הרצאה", number: 10, staff: "פרופ\"ח ברק פישביין" },
      { type: "תרגול", number: 11, staff: "גב' ליאל יחזקאל" },
      { type: "הרצאה", number: 10, staff: "פרופ\"ח ברק פישביין" },
      { type: "תרגול", number: 12, staff: "מר יונתן זוהר" },
    ]);
    expect(map).toEqual({
      "הרצאה 10": "פרופ\"ח ברק פישביין",
      "תרגול 11": "גב' ליאל יחזקאל",
      "תרגול 12": "מר יונתן זוהר",
    });
  });

  it("lists several teachers once each and skips empty or unnumbered rows", () => {
    const map = buildStaffMap([
      { type: "מעבדה", number: "20", staff: "מר א\nגב' ב\nמר א" },
      { type: "  עיצוב  דינאמי", number: 30, staff: "" },
      { type: "הרצאה", number: "", staff: "מר ג" },
    ]);
    expect(map).toEqual({ "מעבדה 20": "מר א, גב' ב" });
  });
});

describe("staffFor", () => {
  const map = { "תרגול 12": "מר יונתן זוהר", "עיצוב דינאמי 30": "גב' ד" };
  it("finds the staff for a CheeseFork label", () => {
    expect(staffFor(map, "תרגול 12")).toBe("מר יונתן זוהר");
    expect(staffFor(map, " עיצוב  דינאמי 30 ")).toBe("גב' ד");
  });
  it("returns null when unknown or unusable", () => {
    expect(staffFor(map, "הרצאה 10")).toBeNull();
    expect(staffFor(map, "מועד א'")).toBeNull();
    expect(staffFor(map, null)).toBeNull();
    expect(staffFor(null, "תרגול 12")).toBeNull();
  });
});
