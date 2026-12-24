import { describe, expect, it } from "vitest";
import { nextTool, percentOf, toolState, type Step, type StepState, type RefreshTool } from "@/lib/refresh-progress";

const steps = (...s: [RefreshTool, StepState][]): Step[] => s.map(([tool, state]) => ({ tool, state }));

describe("reload progress", () => {
  it("counts finished steps out of all of them, failed ones too", () => {
    expect(percentOf([])).toBe(0);
    expect(percentOf(steps(["moodle", "running"]))).toBe(0);
    expect(percentOf(steps(["moodle", "done"]))).toBe(100);
    expect(percentOf(steps(["moodle", "done"], ["moodle", "running"], ["grpp", "running"]))).toBe(33);
    expect(percentOf(steps(["moodle", "done"], ["moodle", "failed"], ["grpp", "running"]))).toBe(67);
    expect(percentOf(steps(["moodle", "done"], ["moodle", "running"], ["grpp", "running"], ["webwork", "running"]))).toBe(25);
  });

  it("Moodle is done only after both of its steps", () => {
    expect(toolState(steps(["moodle", "done"], ["moodle", "running"]), "moodle")).toBe("running");
    expect(toolState(steps(["moodle", "failed"], ["moodle", "running"]), "moodle")).toBe("running");
    expect(toolState(steps(["moodle", "done"], ["moodle", "done"]), "moodle")).toBe("done");
    expect(toolState(steps(["moodle", "failed"], ["moodle", "done"]), "moodle")).toBe("failed");
  });

  it("shows the first tool still running, in a fixed order, and skips finished ones", () => {
    expect(nextTool(steps(["webwork", "running"], ["moodle", "running"]))).toBe("moodle");
    expect(nextTool(steps(["moodle", "done"], ["grpp", "failed"], ["webwork", "running"]))).toBe("webwork");
    expect(nextTool(steps(["moodle", "done"]))).toBeNull();
    expect(nextTool([])).toBeNull();
  });
});
