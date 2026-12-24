import { describe, expect, it } from "vitest";
import { nextStep, prevStep, progressOf, resumeStep, stepsFor, type OnboardingFlow } from "@/components/onboarding/steps";

const START = ["language", "semester", "faculty", "tools"];
const flow = (path: OnboardingFlow["path"], tools: OnboardingFlow["tools"], needs: OnboardingFlow["needs"] = []): OnboardingFlow => ({ path, tools, needs });
const ALL = ["moodle", "cheesefork", "grpp", "webwork", "gradescope"] as const;
const MANUAL = ["cheesefork", "moodle", "grpp"] as const;

describe("resumeStep", () => {
  it("opens the first unanswered question, else the tools", () => {
    expect(resumeStep({ currentSemester: null, faculties: [] })).toBe("language");
    expect(resumeStep({ currentSemester: "202601", faculties: [] })).toBe("faculty");
    expect(resumeStep({ currentSemester: "202601", faculties: ["physics"] })).toBe("tools");
  });
});

describe("onboarding paths", () => {
  it("asks for the faculty and the tools before how to connect them", () => {
    for (const path of ["with", "without"] as const) expect(stepsFor(flow(path, ALL)).slice(0, 5)).toEqual([...START, "method"]);
  });

  it("with nothing picked, goes straight to the courses", () => {
    for (const path of ["with", "without"] as const) {
      expect(stepsFor(flow(path, []))).toEqual([...START, "courses", "done"]);
      expect(nextStep("tools", flow(path, []))).toBe("courses");
      expect(prevStep("courses", flow(path, []))).toBe("tools");
    }
  });

  it("with the extension and everything connected: method → extension → courses → done", () => {
    const f = flow("with", ALL);
    expect(stepsFor(f)).toEqual([...START, "method", "extension", "courses", "done"]);
    expect(nextStep("extension", f)).toBe("courses");
    expect(nextStep("done", f)).toBeNull();
  });

  it("with the extension, shows the by-hand steps only of picked tools that didn't connect", () => {
    expect(stepsFor(flow("with", ALL, MANUAL)).slice(5)).toEqual(["extension", "cheesefork", "moodle", "grpp", "courses", "done"]);
    expect(nextStep("extension", flow("with", ALL, ["grpp"]))).toBe("grpp");
    expect(stepsFor(flow("with", ["moodle"], MANUAL)).slice(5)).toEqual(["extension", "moodle", "courses", "done"]);
  });

  it("without the extension: the by-hand step of each picked tool, connected or not", () => {
    expect(stepsFor(flow("without", ["moodle"])).slice(4)).toEqual(["method", "moodle", "courses", "done"]);
    expect(stepsFor(flow("without", ALL)).slice(4)).toEqual(["method", "cheesefork", "moodle", "grpp", "courses", "done"]);
    expect(stepsFor(flow("without", ["gradescope"])).slice(4)).toEqual(["method", "courses", "done"]);
  });

  it("a step that was just connected (no longer listed) continues to the next listed one", () => {
    expect(nextStep("cheesefork", flow("with", ALL, ["grpp"]))).toBe("grpp");
    expect(nextStep("moodle", flow("with", ALL))).toBe("courses");
  });

  it("goes back along the path, and not before the first step", () => {
    expect(prevStep("courses", flow("with", ALL))).toBe("extension");
    expect(prevStep("moodle", flow("with", ALL, MANUAL))).toBe("cheesefork");
    expect(prevStep("moodle", flow("without", ["moodle"]))).toBe("method");
    expect(prevStep("language", flow("with", ALL))).toBeNull();
  });

  it("counts progress on the path's own list, placing unlisted steps where they'd be", () => {
    expect(progressOf("language", flow("with", ALL))).toMatchObject({ index: 0, total: 8 });
    expect(progressOf("grpp", flow("with", ALL, MANUAL))).toMatchObject({ index: 8, total: 11 });
    expect(progressOf("grpp", flow("with", ALL)).index).toBe(6);
  });
});
