import { describe, expect, it } from "vitest";
import { MIN_GAP_MS, RUNNING_TTL_MS, buildImportBody, parseConfig, readData, readTools, shouldRun } from "../lib/sync";

const set = { name: "HW1", opensLocal: null, dueLocal: "2026-12-22T23:59", progress: 60, successRate: 45 };

describe("parseConfig", () => {
  const allowed = new Set(["http://localhost:3000"]);
  it("keeps a valid semester from an allowed origin", () => {
    expect(parseConfig({ semester: "202601", origin: "http://localhost:3000" }, allowed)).toEqual({ semester: "202601", origin: "http://localhost:3000", gradescope: false });
  });
  it("drops bad semesters, other origins and junk", () => {
    expect(parseConfig({ semester: "2026", origin: "http://localhost:3000" }, allowed)).toBeNull();
    expect(parseConfig({ semester: "202601", origin: "https://evil.example" }, allowed)).toBeNull();
    expect(parseConfig(undefined, allowed)).toBeNull();
  });
});

describe("shouldRun", () => {
  const now = 1_000_000_000;
  it("runs the first time and after the gap", () => {
    expect(shouldRun(now, null, null)).toBe(true);
    expect(shouldRun(now, now - MIN_GAP_MS, null)).toBe(true);
  });
  it("waits within the gap or while a walk runs", () => {
    expect(shouldRun(now, now - MIN_GAP_MS + 1, null)).toBe(false);
    expect(shouldRun(now, null, now - 1000)).toBe(false);
  });
  it("ignores a walk that died", () => {
    expect(shouldRun(now, null, now - RUNNING_TTL_MS)).toBe(true);
  });
});

describe("readData / readTools", () => {
  it("reads the envelope's data", () => {
    expect(readData({ data: { a: 1 }, meta: {} })).toEqual({ a: 1 });
    expect(readData({ error: { code: "unauthenticated" } })).toBeNull();
  });
  it("keeps tools with a course number, and only when connected", () => {
    const tools = [{ launchUrl: "u", courseNumber: "104031", courseName: "x" }, { launchUrl: "v", courseNumber: null, courseName: "y" }];
    expect(readTools({ connected: true, tools })).toEqual([tools[0]]);
    expect(readTools({ connected: false, tools })).toBeNull();
    expect(readTools(null)).toBeNull();
  });
});

describe("buildImportBody", () => {
  it("keeps courses with sets and caps names and sets", () => {
    const body = buildImportBody("202601", [
      { courseNumber: "104031", courseName: "n".repeat(300), sets: Array.from({ length: 250 }, () => set) },
      { courseNumber: "104032", courseName: "empty", sets: [] },
      { courseNumber: "12", courseName: "bad", sets: [set] },
    ]);
    expect(body?.courses).toHaveLength(1);
    expect(body?.courses[0]!.courseName).toHaveLength(200);
    expect(body?.courses[0]!.sets).toHaveLength(200);
  });
  it("is null with nothing to send", () => {
    expect(buildImportBody("202601", [])).toBeNull();
  });
});
