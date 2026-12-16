export const ONBOARDING_STEPS = ["language", "semester", "moodle", "cheesefork", "courses", "done"] as const;
export type OnboardingStepId = (typeof ONBOARDING_STEPS)[number];

export function nextStep(step: OnboardingStepId): OnboardingStepId | null {
  const i = ONBOARDING_STEPS.indexOf(step);
  return ONBOARDING_STEPS[i + 1] ?? null;
}
export function prevStep(step: OnboardingStepId): OnboardingStepId | null {
  const i = ONBOARDING_STEPS.indexOf(step);
  return i > 0 ? (ONBOARDING_STEPS[i - 1] ?? null) : null;
}
