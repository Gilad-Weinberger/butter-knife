/**
 * Onboarding (PRD §5.3 Flow A): language → semester → CheeseFork → method, then one of two paths:
 * - "with" the companion extension: install it, connect Moodle automatically → courses → done
 * - "without": the Moodle step (calendar link or pasted sign-in link) → courses → done
 * GR++ (`grpp`) joins the "with" path in a later phase.
 */
export const ONBOARDING_STEPS = ["language", "semester", "cheesefork", "method", "extension", "moodle", "courses", "done"] as const;
export type OnboardingStepId = (typeof ONBOARDING_STEPS)[number];

export const ONBOARDING_PATHS = ["with", "without"] as const;
export type OnboardingPath = (typeof ONBOARDING_PATHS)[number];

const COMMON_START = ["language", "semester", "cheesefork", "method"] as const satisfies readonly OnboardingStepId[];
const COMMON_END = ["courses", "done"] as const satisfies readonly OnboardingStepId[];

export function stepsFor(path: OnboardingPath): readonly OnboardingStepId[] {
  return path === "with" ? [...COMMON_START, "extension", ...COMMON_END] : [...COMMON_START, "moodle", ...COMMON_END];
}

/** The step after this one. A step outside the path (e.g. Moodle opened from the setup checklist) continues to courses. */
export function nextStep(step: OnboardingStepId, path: OnboardingPath): OnboardingStepId | null {
  const list = stepsFor(path);
  const i = list.indexOf(step);
  if (i < 0) return "courses";
  return list[i + 1] ?? null;
}

/** The step before this one. A step outside the path goes back to the method choice. */
export function prevStep(step: OnboardingStepId, path: OnboardingPath): OnboardingStepId | null {
  const list = stepsFor(path);
  const i = list.indexOf(step);
  if (i < 0) return "method";
  return i > 0 ? (list[i - 1] ?? null) : null;
}

/** Where a step sits in its path, for the progress dots. A step outside the path counts as the path's own branch step. */
export function progressOf(step: OnboardingStepId, path: OnboardingPath): { index: number; total: number; list: readonly OnboardingStepId[] } {
  const list = stepsFor(path);
  const i = list.indexOf(step);
  return { index: i >= 0 ? i : list.indexOf("method") + 1, total: list.length, list };
}
