import { describe, expect, it } from "vitest";
import { nextStep, prevStep, progressOf, stepsFor } from "@/components/onboarding/steps";

const NONE = { moodle: false, grpp: false };
const BOTH = { moodle: true, grpp: true };

describe("onboarding paths", () => {
  it("starts with language, semester, CheeseFork and the method choice on both paths", () => {
    expect(stepsFor("with").slice(0, 4)).toEqual(["language", "semester", "cheesefork", "method"]);
    expect(stepsFor("without").slice(0, 4)).toEqual(["language", "semester", "cheesefork", "method"]);
  });

  it("with the extension and everything connected: method → extension → courses → done", () => {
    expect(stepsFor("with", NONE)).toEqual(["language", "semester", "cheesefork", "method", "extension", "courses", "done"]);
    expect(nextStep("method", "with", NONE)).toBe("extension");
    expect(nextStep("extension", "with", NONE)).toBe("courses");
    expect(nextStep("done", "with", NONE)).toBeNull();
  });

  it("with the extension, shows only the manual steps for what didn't connect", () => {
    expect(stepsFor("with", BOTH).slice(4)).toEqual(["extension", "moodle", "grpp", "courses", "done"]);
    expect(nextStep("extension", "with", { moodle: false, grpp: true })).toBe("grpp");
    expect(nextStep("extension", "with", { moodle: true, grpp: false })).toBe("moodle");
    expect(nextStep("moodle", "with", BOTH)).toBe("grpp");
    expect(nextStep("moodle", "with", { moodle: true, grpp: false })).toBe("courses");
  });

  it("a step that was just connected (no longer listed) continues to the next listed one", () => {
    // On the manual Moodle step, Moodle connects: moodle drops off the list, GR++ is still missing.
    expect(nextStep("moodle", "with", { moodle: false, grpp: true })).toBe("grpp");
    expect(nextStep("grpp", "with", NONE)).toBe("courses");
  });

  it("without the extension: method → moodle → courses (the current flow), never GR++", () => {
    expect(stepsFor("without", BOTH)).toEqual(["language", "semester", "cheesefork", "method", "moodle", "courses", "done"]);
    expect(nextStep("moodle", "without")).toBe("courses");
    expect(nextStep("grpp", "without")).toBe("courses");
    expect(nextStep("extension", "without")).toBe("moodle");
  });

  it("goes back along the path, and not before the first step", () => {
    expect(prevStep("courses", "with", NONE)).toBe("extension");
    expect(prevStep("courses", "with", BOTH)).toBe("grpp");
    expect(prevStep("grpp", "with", BOTH)).toBe("moodle");
    expect(prevStep("moodle", "with", NONE)).toBe("extension");
    expect(prevStep("moodle", "without")).toBe("method");
    expect(prevStep("language", "with")).toBeNull();
  });

  it("counts progress on the path's own list, placing unlisted steps where they'd be", () => {
    expect(progressOf("language", "with", NONE)).toMatchObject({ index: 0, total: 7 });
    expect(progressOf("grpp", "with", BOTH)).toMatchObject({ index: 6, total: 9 });
    expect(progressOf("moodle", "without")).toMatchObject({ index: 4, total: 7 });
    expect(progressOf("grpp", "with", NONE).index).toBe(5);
  });
});
