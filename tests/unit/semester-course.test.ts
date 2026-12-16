import { describe, expect, it } from "vitest";
import { extractCourseNumber, normalizeCourseNumber, sapToDisplay, displayToSap } from "@/shared/domain/course-number";
import { fromSap, moodleHostFor, parseSemesterCode, pickCurrentSemester, preferredSemester, sapSemester, semesterNames } from "@/shared/domain/semester";

describe("semester codes (C1, C9, C10)", () => {
  it("parses CheeseFork codes", () => {
    expect(parseSemesterCode("202601")).toMatchObject({ year: 2026, season: "winter" });
    expect(parseSemesterCode("202600")).toBeNull();
    expect(parseSemesterCode("202604")).toBeNull();
  });
  it("maps to and from SAP numbering", () => {
    expect(sapSemester("202602")).toEqual({ year: 2026, sap: 201 });
    expect(fromSap(2025, 202)).toBe("202503");
    expect(fromSap(2025, 203)).toBeNull();
  });
  it("derives the Moodle host from the academic year", () => {
    expect(moodleHostFor("202601")).toBe("moodle26.technion.ac.il");
    expect(moodleHostFor("202503")).toBe("moodle25.technion.ac.il");
  });
  it("names semesters in both languages", () => {
    expect(semesterNames("202601")).toEqual({ he: "חורף 2026-2027", en: "Winter 2026–27" });
    expect(semesterNames("202602")?.en).toBe("Spring 2027");
  });
  it("picks the current semester, else the upcoming one, else the latest", () => {
    const list = [
      { code: "202502", startsOn: "2026-04-12", endsOn: "2026-08-29" },
      { code: "202601", startsOn: "2026-10-28", endsOn: "2027-03-23" },
    ];
    expect(pickCurrentSemester(list, "2026-11-01")?.code).toBe("202601");
    expect(pickCurrentSemester(list, "2026-09-15")?.code).toBe("202601");
    expect(pickCurrentSemester(list, "2027-05-01")?.code).toBe("202601");
    expect(pickCurrentSemester([], "2027-05-01")).toBeNull();
  });

  it("drops a profile choice that has ended once a newer semester is current", () => {
    const spring = { code: "202502", endsOn: "2026-08-29" };
    expect(preferredSemester(spring, "202601", "2026-11-01")).toBe("202601");
    expect(preferredSemester(spring, "202502", "2026-11-01")).toBe("202502");
    expect(preferredSemester(spring, "202601", "2026-05-01")).toBe("202502");
    expect(preferredSemester(null, "202601", "2026-11-01")).toBe("202601");
    expect(preferredSemester({ code: "202601", endsOn: "2027-03-23" }, "202502", "2026-11-01")).toBe("202601");
  });
});

describe("course numbers", () => {
  it("converts SAP 8-digit ⇄ 6-digit", () => {
    expect(sapToDisplay("02340114")).toBe("234114");
    expect(displayToSap("234114")).toBe("02340114");
    expect(normalizeCourseNumber(" 00140003 ")).toBe("014003");
  });
  it("extracts from free text without matching longer digit runs", () => {
    expect(extractCourseNumber("234114 - מבוא למדמ\"ח")).toBe("234114");
    expect(extractCourseNumber("קורס 02340218 חורף")).toBe("234218");
    expect(extractCourseNumber("id 2341145")).toBeNull();
  });
});
