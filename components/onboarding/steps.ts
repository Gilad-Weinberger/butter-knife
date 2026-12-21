/**
 * Onboarding (PRD §5.3 Flow A): language → semester → CheeseFork → method, then one of two paths:
 * - "with" the companion extension: one step tries Moodle, WebWork and GR++ through the extension;
 *   only what didn't connect there comes next (the manual Moodle and/or GR++ step) → courses → done
 * - "without": the Moodle step (calendar link or pasted sign-in link) → courses → done
 *
 * ONBOARDING_STEPS is also the canonical order: a step that isn't on the current list (opened
 * from Settings or the setup checklist, or connected in the meantime) continues to the next
 * listed step after it, and goes back to the last listed step before it.
 */
export const ONBOARDING_STEPS = ["language", "semester", "cheesefork", "method", "extension", "moodle", "grpp", "courses", "done"] as const;
export type OnboardingStepId = (typeof ONBOARDING_STEPS)[number];

export const ONBOARDING_PATHS = ["with", "without"] as const;
export type OnboardingPath = (typeof ONBOARDING_PATHS)[number];

/** What the extension step didn't connect, so the "with" path shows its manual step. */
export interface OnboardingNeeds {
  moodle: boolean;
  grpp: boolean;
}
export const NO_NEEDS: OnboardingNeeds = { moodle: false, grpp: false };

const COMMON_START = ["language", "semester", "cheesefork", "method"] as const satisfies readonly OnboardingStepId[];
const COMMON_END = ["courses", "done"] as const satisfies readonly OnboardingStepId[];

export function stepsFor(path: OnboardingPath, needs: OnboardingNeeds = NO_NEEDS): readonly OnboardingStepId[] {
  if (path === "without") return [...COMMON_START, "moodle", ...COMMON_END];
  return [...COMMON_START, "extension", ...(needs.moodle ? (["moodle"] as const) : []), ...(needs.grpp ? (["grpp"] as const) : []), ...COMMON_END];
}

const order = (s: OnboardingStepId) => ONBOARDING_STEPS.indexOf(s);

export function nextStep(step: OnboardingStepId, path: OnboardingPath, needs: OnboardingNeeds = NO_NEEDS): OnboardingStepId | null {
  return stepsFor(path, needs).find((s) => order(s) > order(step)) ?? null;
}

export function prevStep(step: OnboardingStepId, path: OnboardingPath, needs: OnboardingNeeds = NO_NEEDS): OnboardingStepId | null {
  return [...stepsFor(path, needs)].reverse().find((s) => order(s) < order(step)) ?? null;
}

/** Where a step sits in its path, for the progress dots. A step outside the list sits where it would be. */
export function progressOf(step: OnboardingStepId, path: OnboardingPath, needs: OnboardingNeeds = NO_NEEDS): { index: number; total: number; list: readonly OnboardingStepId[] } {
  const list = stepsFor(path, needs);
  const i = list.indexOf(step);
  return { index: i >= 0 ? i : list.filter((s) => order(s) < order(step)).length, total: list.length, list };
}
