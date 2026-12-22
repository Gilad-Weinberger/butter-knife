import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseRequest } from "../lib/capture";
import { gradescopeImportBody, isAccountPage, parseAccount, parseCourse, parseCourseIds, readPlan, toInstant } from "../lib/gradescope";
import { parseConfig } from "../lib/sync";

// Stand-in pages (see the note at the top of each file), not saved ones.
const page = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");
const GS = "https://www.gradescope.com";

describe("the course list", () => {
  it("reads the student's courses with their terms, and leaves out ones they teach", () => {
    expect(parseAccount(page("gs-account.html"))).toEqual([
      { id: "1001", shortName: "234114", fullName: "Intro to CS & Programming", term: "Fall 2026" },
      { id: "1002", shortName: "Discrete Math", fullName: "מתמטיקה דיסקרטית", term: "Fall 2026" },
      { id: "1003", shortName: "104031", fullName: "Infi 1", term: "Spring 2026" },
    ]);
  });
  it("tells an empty list from another page", () => {
    expect(parseAccount('<div id="account-show"></div>')).toEqual([]);
    expect(parseAccount("<h1>Log in</h1>")).toBeNull();
  });
  it("knows when the student is signed out", () => {
    expect(isAccountPage(200, `${GS}/account`, GS)).toBe(true);
    expect(isAccountPage(401, `${GS}/account`, GS)).toBe(false);
    expect(isAccountPage(200, `${GS}/login`, GS)).toBe(false);
    expect(isAccountPage(200, "https://evil.example/account", GS)).toBe(false);
  });
});

describe("a course page", () => {
  const list = parseCourse(page("gs-course.html"))!;
  it("reads titles, dates and submitted or not", () => {
    expect(list).toEqual([
      { id: "501", title: "HW 3 Q1", opensAt: "2026-12-01T06:00:00.000Z", dueAt: "2026-12-22T21:59:00.000Z", submitted: true },
      { id: "502", title: "HW 3 Q2 & Q3", opensAt: "2026-12-01T06:00:00.000Z", dueAt: "2026-12-22T21:59:00.000Z", submitted: false },
      { id: "503", title: "HW 2 wet", opensAt: null, dueAt: "2026-12-08T21:59:00.000Z", submitted: true },
    ]);
  });
  it("never passes on scores or submission ids", () => {
    expect(JSON.stringify(list)).not.toMatch(/9\.0|77001/);
  });
  it("is null when the page has no assignments table", () => {
    expect(parseCourse("<h1>Log in</h1>")).toBeNull();
  });
});

it("reads a time only with its zone", () => {
  expect(toInstant("2026-12-22 23:59:00 -0800")).toBe("2026-12-23T07:59:00.000Z");
  expect(toInstant("2026-12-22T23:59:00Z")).toBe("2026-12-22T23:59:00.000Z");
  expect(toInstant("2026-12-22 23:59")).toBeNull();
  expect(toInstant(null)).toBeNull();
});

describe("messages", () => {
  it("accepts only numeric course ids, at most 12", () => {
    expect(parseCourseIds(["1", "2", "1"])).toEqual(["1", "2"]);
    expect(parseCourseIds(["../account"])).toBeNull();
    expect(parseCourseIds(Array.from({ length: 20 }, (_, i) => String(i)))).toHaveLength(12);
    expect(parseRequest({ type: "gradescope.read", courses: ["1/edit"] })).toBeNull();
    expect(parseRequest({ type: "gradescope.list" })).toEqual({ type: "gradescope.list", signIn: false });
  });
  it("syncs Gradescope on a schedule only when the app says it is connected", () => {
    const origins = new Set(["https://a.example"]);
    const base = { semester: "202601", origin: "https://a.example" };
    expect(parseConfig(base, origins)?.gradescope).toBe(false);
    expect(parseConfig({ ...base, gradescope: true }, origins)?.gradescope).toBe(true);
  });
  it("reads nothing when the server says it is disconnected", () => {
    expect(readPlan({ connected: false, read: [{ id: "1" }], ask: [] })).toBeNull();
    expect(readPlan({ connected: true, read: [{ id: "1", courseNumber: "234114" }], ask: [] })).toEqual(["1"]);
  });
  it("leaves unreadable pages out of the import", () => {
    const c = { id: "1", shortName: "a", fullName: "b", term: null };
    expect(gradescopeImportBody("202601", [c], [{ id: "1", assignments: null }])).toBeNull();
    expect(gradescopeImportBody("202601", [c], [{ id: "1", assignments: [] }])?.courses).toHaveLength(1);
  });
});
