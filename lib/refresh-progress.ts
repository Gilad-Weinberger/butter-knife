/**
 * The progress of a reload. Pure: the store (lib/stores/refresh.ts) and the row share it.
 * A step is one sync. A tool can have more than one: Moodle's deadlines, then its submissions and files.
 */
export const REFRESH_TOOLS = ["moodle", "grpp", "webwork", "gradescope"] as const;
export type RefreshTool = (typeof REFRESH_TOOLS)[number];
export type StepState = "running" | "done" | "failed";
export interface Step {
  tool: RefreshTool;
  state: StepState;
}

/** Finished steps out of all of them, failed ones too: real progress, nothing guessed in between. */
export function percentOf(steps: readonly Step[]): number {
  if (steps.length === 0) return 0;
  return Math.round((100 * steps.filter((s) => s.state !== "running").length) / steps.length);
}

/** A tool runs until its last step ends; one failed step makes it failed. */
export function toolState(steps: readonly Step[], tool: RefreshTool): StepState {
  const own = steps.filter((s) => s.tool === tool);
  if (own.some((s) => s.state === "running")) return "running";
  return own.some((s) => s.state === "failed") ? "failed" : "done";
}

/** The first tool still running, in the fixed order. Null when all are finished. */
export function nextTool(steps: readonly Step[]): RefreshTool | null {
  return REFRESH_TOOLS.find((t) => steps.some((s) => s.tool === t && s.state === "running")) ?? null;
}
