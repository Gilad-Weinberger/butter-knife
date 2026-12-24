import { describe, expect, it } from "vitest";
import { allowedExtensions, typeAllowed, validFileName } from "@/shared/domain/file-types";
import { homeworkNumber, matchFiles, scoreItem, type CourseItem } from "@/shared/domain/moodle-files";

let id = 0;
const item = (name: string, position: number, over: Partial<CourseItem> = {}): CourseItem => ({ id: ++id, name, module: "resource", instance: id, sectionId: 1, section: "", position, visible: true, ...over });
const assign = (name: string, position = 5, sectionId = 1) => item(name, position, { module: "assign", sectionId });
const names = (a: CourseItem, items: CourseItem[]) => matchFiles(a, [a, ...items]).map((i) => i.name);

describe("homeworkNumber", () => {
  it.each([
    ["גיליון 6", 6],
    ["גליון מספר 6", 6],
    ["הגשת תרגיל בית 04", 4],
    ["תרגיל-בית 12 - שאלות", 12],
    ['ש"ב 3', 3],
    ["HW3", 3],
    ["Wet HW 1", 1],
    ["Homework #7", 7],
    ["hw_2.pdf", 2],
    ["הרצאה 6", null],
    ["מבוא 2026", null],
    ["תרגיל 2026", null],
  ])("%s → %s", (name, n) => expect(homeworkNumber(name)).toBe(n));
});

describe("matchFiles", () => {
  it("takes the file with the assignment's number and name", () => {
    expect(names(assign("הגשת גיליון 6"), [item("גיליון 5", 2), item("גיליון 6", 3), item("גיליון 7", 6)])).toEqual(["גיליון 6"]);
  });
  it("finds it in another section, when the name is the same and it is close", () => {
    expect(names(assign("גיליון 6"), [item("גיליון 6", 4, { sectionId: 2 })])).toEqual(["גיליון 6"]);
  });
  it("never takes another homework's file, even right beside it", () => {
    expect(names(assign("HW 2"), [item("HW 1", 4), item("HW 3", 6)])).toEqual([]);
  });
  it("leaves out solutions, lectures and tutorials, unless the assignment is called that", () => {
    expect(names(assign("תרגיל 4"), [item("פתרון תרגיל 4", 4), item("הרצאה 4", 6), item("תרגול 4", 6), item("ex4_sol.pdf", 6)])).toEqual([]);
    expect(scoreItem(assign("סיכום הרצאה 4"), item("הרצאה 4", 4))).not.toBeNull();
  });
  it("skips hidden items and things that aren't files", () => {
    expect(names(assign("HW 2"), [item("HW 2", 4, { visible: false }), item("HW 2", 6, { module: "forum" })])).toEqual([]);
  });
  it("takes a file without a number, when it's the only one beside it", () => {
    expect(names(assign("פרויקט סיום"), [item("הנחיות", 6)])).toEqual(["הנחיות"]);
  });
  it("finds nothing when two fit equally well", () => {
    expect(names(assign("Quiz"), [item("Practice A", 4), item("Practice B", 6)])).toEqual([]);
  });
  it("prefers numbered files to neighbours, and shows at most 3", () => {
    const files = [item("הערות", 6), item("HW 2 part a", 4), item("HW 2 part b", 3), item("HW 2 part c", 7), item("HW 2 part d", 8)];
    const found = names(assign("HW 2"), files);
    expect(found).toHaveLength(3);
    expect(found).not.toContain("הערות");
  });
});

describe("file types", () => {
  it("reads Moodle's setting", () => {
    expect(allowedExtensions("")).toBeNull();
    expect(allowedExtensions("*")).toBeNull();
    expect(allowedExtensions(".pdf,.zip")).toEqual([".pdf", ".zip"]);
    expect(allowedExtensions("*.c; .h")).toEqual([".c", ".h"]);
    expect(allowedExtensions("application/pdf")).toEqual([".pdf"]);
    expect(allowedExtensions("document")).toContain(".docx");
    expect(allowedExtensions(".pdf strange_group")).toBe("unknown");
  });
  it("compares by the last extension, in any case", () => {
    expect(typeAllowed("HW.PDF", [".pdf"])).toBe(true);
    expect(typeAllowed("hw.pdf.exe", [".pdf"])).toBe(false);
    expect(typeAllowed("noextension", [".pdf"])).toBe(false);
    expect(typeAllowed("anything", null)).toBe(true);
  });
  it("refuses names with paths, control characters or nothing in them", () => {
    for (const ok of ["hw 2.pdf", "גיליון 6 (1).pdf", "a.tar.gz"]) expect(validFileName(ok)).toBe(true);
    for (const bad of ["", "../x.pdf", "a\\b", "a\nb", ".hidden", " x.pdf", "x".repeat(201)]) expect(validFileName(bad)).toBe(false);
  });
});
