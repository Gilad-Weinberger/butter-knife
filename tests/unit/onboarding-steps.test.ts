import { describe, expect, it } from "vitest";
import { nextStep, prevStep, progressOf, stepsFor } from "@/components/onboarding/steps";

describe("onboarding paths", () => {
  it("starts with language, semester, CheeseFork and the method choice on both paths", () => {
    expect(stepsFor("with").slice(0, 4)).toEqual(["language", "semester", "cheesefork", "method"]);
    expect(stepsFor("without").slice(0, 4)).toEqual(["language", "semester", "cheesefork", "method"]);
  });

  it("with the extension: method → extension → courses → done", () => {
    expect(nextStep("cheesefork", "with")).toBe("method");
    expect(nextStep("method", "with")).toBe("extension");
    expect(nextStep("extension", "with")).toBe("courses");
    expect(nextStep("courses", "with")).toBe("done");
    expect(nextStep("done", "with")).toBeNull();
    expect(stepsFor("with")).not.toContain("moodle");
  });

  it("without the extension: method → moodle → courses (the current flow)", () => {
    expect(nextStep("method", "without")).toBe("moodle");
    expect(nextStep("moodle", "without")).toBe("courses");
    expect(stepsFor("without")).not.toContain("extension");
  });

  it("goes back along the path, and not before the first step", () => {
    expect(prevStep("extension", "with")).toBe("method");
    expect(prevStep("moodle", "without")).toBe("method");
    expect(prevStep("courses", "with")).toBe("extension");
    expect(prevStep("courses", "without")).toBe("moodle");
    expect(prevStep("language", "with")).toBeNull();
  });

  it("a step outside the path (opened from the setup checklist) continues to courses and back to method", () => {
    expect(nextStep("moodle", "with")).toBe("courses");
    expect(prevStep("moodle", "with")).toBe("method");
    expect(nextStep("extension", "without")).toBe("courses");
  });

  it("counts progress on the path's own list", () => {
    expect(progressOf("language", "with")).toMatchObject({ index: 0, total: 7 });
    expect(progressOf("moodle", "without")).toMatchObject({ index: 4, total: 7 });
    expect(progressOf("moodle", "with").index).toBe(4);
  });
});
