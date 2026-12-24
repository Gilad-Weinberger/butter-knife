import type { PluginId } from "@/shared/domain/plugins";

/**
 * Onboarding (PRD §5.3 Flow A): language → semester → faculty → tools → method, then one of two
 * paths, each only for the tools the student picked:
 * - "with" the companion extension: one step connects them through the extension; only what
 *   didn't connect there and can be done by hand comes next (CheeseFork, Moodle, GR++) → courses → done
 * - "without": the by-hand step of each picked tool that has one → courses → done
 * Nothing picked: straight from tools to courses.
 *
 * ONBOARDING_STEPS is also the canonical order: a step that isn't on the current list (opened
 * by its address, or connected in the meantime) continues to the next listed step after it, and
 * goes back to the last listed step before it.
 */
export const ONBOARDING_STEPS = ["language", "semester", "faculty", "tools", "method", "extension", "cheesefork", "moodle", "grpp", "courses", "done"] as const;
export type OnboardingStepId = (typeof ONBOARDING_STEPS)[number];

export const ONBOARDING_PATHS = ["with", "without"] as const;
export type OnboardingPath = (typeof ONBOARDING_PATHS)[number];

/** The tools that can be connected by hand, in step order. Each is also a step ID. */
export const MANUAL_TOOLS = ["cheesefork", "moodle", "grpp"] as const satisfies readonly (OnboardingStepId & PluginId)[];
export type ManualTool = (typeof MANUAL_TOOLS)[number];

export interface OnboardingFlow {
  path: OnboardingPath;
  /** The tools the student picked: nothing else is connected. */
  tools: readonly PluginId[];
  /** Picked, not connected yet and not skipped: the "with" path shows their by-hand step. */
  needs: readonly ManualTool[];
}

export function stepsFor({ path, tools, needs }: OnboardingFlow): readonly OnboardingStepId[] {
  const connect: OnboardingStepId[] =
    tools.length === 0
      ? []
      : path === "without"
        ? ["method", ...MANUAL_TOOLS.filter((t) => tools.includes(t))]
        : ["method", "extension", ...MANUAL_TOOLS.filter((t) => tools.includes(t) && needs.includes(t))];
  return ["language", "semester", "faculty", "tools", ...connect, "courses", "done"];
}

/**
 * Where "Continue onboarding" goes: the first question without an answer, else the tools
 * (everything after them only connects what is picked there).
 */
export function resumeStep(me: { currentSemester: string | null; faculties: readonly string[] }): OnboardingStepId {
  if (!me.currentSemester) return "language";
  return me.faculties.length ? "tools" : "faculty";
}

const order = (s: OnboardingStepId) => ONBOARDING_STEPS.indexOf(s);

export function nextStep(step: OnboardingStepId, flow: OnboardingFlow): OnboardingStepId | null {
  return stepsFor(flow).find((s) => order(s) > order(step)) ?? null;
}

export function prevStep(step: OnboardingStepId, flow: OnboardingFlow): OnboardingStepId | null {
  return [...stepsFor(flow)].reverse().find((s) => order(s) < order(step)) ?? null;
}

/** Where a step sits in its path, for the progress dots. A step outside the list sits where it would be. */
export function progressOf(step: OnboardingStepId, flow: OnboardingFlow): { index: number; total: number; list: readonly OnboardingStepId[] } {
  const list = stepsFor(flow);
  const i = list.indexOf(step);
  return { index: i >= 0 ? i : list.filter((s) => order(s) < order(step)).length, total: list.length, list };
}
