import { describe, expect, it } from "vitest";
import { findBase, homeworkKey, matchCourses, mergedDueAt, termFit, type MatchItem } from "@/shared/domain/gradescope-match";

const S = "202601"; // winter 2026-27
const gs = (id: string, shortName: string, term: string | null = "Fall 2026", fullName = "Course") => ({ id, shortName, fullName, term });

describe("termFit", () => {
  it.each([
    ["Fall 2026", S, "fits"],
    ["Winter 2027", S, "fits"],
    ["Winter 2026", S, "fits"],
    ["Fall 2027", S, "other"],
    ["Fall 2025", S, "other"],
    ["Spring 2027", S, "other"],
    ["Spring 2027", "202602", "fits"],
    ["Spring 2026", "202602", "other"],
    ["Summer 2027", "202603", "fits"],
    ["חורף 2026", S, "fits"],
    ["Other", S, "unknown"],
    [null, S, "unknown"],
  ])("%s in %s: %s", (term, sem, fit) => expect(termFit(term, sem)).toBe(fit));
});

describe("matchCourses", () => {
  const mine = new Set(["234114", "104031"]);
  it("reads a course whose number the student takes, in either form", () => {
    expect(matchCourses([gs("1", "234114"), gs("2", "Infi", "Winter 2027", "01040031 Infi 1M")], S, mine, {})).toEqual({
      read: [{ id: "1", courseNumber: "234114" }, { id: "2", courseNumber: "104031" }],
      ask: [],
    });
  });
  it("asks about anything else", () => {
    const { read, ask } = matchCourses([gs("1", "Intro to CS"), gs("2", "236350"), gs("3", "234114", "Spring 2026"), gs("4", "234114", null)], S, mine, {});
    expect(read).toEqual([]);
    expect(ask.map((a) => [a.id, a.otherTerm])).toEqual([["1", false], ["2", false], ["3", true], ["4", false]]);
  });
  it("follows the student's choices", () => {
    const { read, ask } = matchCourses([gs("1", "Intro"), gs("2", "234114"), gs("3", "Old")], S, mine, { "1": "104031", "2": null, "3": "236999" });
    expect(read).toEqual([{ id: "1", courseNumber: "104031" }]);
    expect(ask).toEqual([]); // 3 was matched to a course they don't take this semester
  });
});

describe("homeworkKey", () => {
  it.each([
    ["HW 3 Q1", 3, null],
    ["HW3 - Question 2", 3, null],
    ["hw03q2", 3, null],
    ["Homework #3", 3, null],
    ["Homework 12: pointers", 12, null],
    ["Assignment 3, exercise 1", 3, null],
    ["HW 3 Exercise 2", 3, null],
    ["Exercise 2 (HW 3)", 3, null],
    ["תרגיל בית 3", 3, null],
    ["תרגיל בית מספר 3 - שאלה 2", 3, null],
    ["ש\"ב 4", 4, null],
    ["תרגיל 5", 5, null],
    ["HW2 Wet", 2, "wet"],
    ["תרגיל בית 2 - יבש", 2, "dry"],
    ["HW2 dry + wet", 2, null],
  ])("%s", (title, number, kind) => expect(homeworkKey(title)).toEqual({ number, kind }));
  it.each(["Q1", "Question 2", "Midterm 2026", "Practice", "HW 2026", "שאלה 3"])("%s names no homework", (title) => expect(homeworkKey(title)).toBeNull());
});

describe("findBase", () => {
  const m = (id: string, title: string, dueAt = "2026-12-22T21:59:00Z", courseId = "c"): MatchItem => ({ id, title, dueAt, courseId });
  it("puts every question under its one Moodle homework", () => {
    const moodle = [m("m2", "תרגיל בית 2"), m("m3", "תרגיל בית 3")];
    for (const t of ["HW 3 Q1", "HW3 - Question 2", "Homework 3 part c"]) expect(findBase(m("g", t), moodle)).toBe("m3");
  });
  it("needs the same course and close deadlines", () => {
    expect(findBase(m("g", "HW 3"), [m("m", "HW 3", undefined, "other")])).toBeNull();
    expect(findBase(m("g", "HW 3"), [m("m", "HW 3", "2026-12-24T21:59:00Z")])).toBe("m");
    expect(findBase(m("g", "HW 3"), [m("m", "HW 3", "2026-12-24T22:00:00Z")])).toBeNull();
  });
  it("keeps dry and wet apart", () => {
    const both = [m("d", "HW 2 dry"), m("w", "HW 2 wet")];
    expect(findBase(m("g", "HW2 Wet Q1"), both)).toBe("w");
    expect(findBase(m("g", "HW2 Q1"), both)).toBeNull();
    expect(findBase(m("g", "HW2 Q1"), [both[0]!])).toBeNull();
    expect(findBase(m("g", "HW2 wet"), [m("m", "HW 2")])).toBe("m");
  });
  it("leaves it alone when two fit, or the title names no homework", () => {
    expect(findBase(m("g", "HW 3"), [m("a", "HW 3"), m("b", "תרגיל בית 3")])).toBeNull();
    expect(findBase(m("g", "Q1"), [m("a", "HW 1")])).toBeNull();
  });
});

it("the merged deadline is the next part to hand in, then the last one", () => {
  const p = (dueAt: string, submitted: boolean) => ({ dueAt, submitted });
  expect(mergedDueAt([p("2026-12-22T10:00:00Z", true), p("2026-12-25T10:00:00Z", false), p("2026-12-24T10:00:00Z", false)])).toBe("2026-12-24T10:00:00Z");
  expect(mergedDueAt([p("2026-12-22T10:00:00Z", true), p("2026-12-24T10:00:00Z", true)])).toBe("2026-12-24T10:00:00Z");
  expect(mergedDueAt([])).toBeNull();
});
