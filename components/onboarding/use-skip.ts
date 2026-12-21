"use client";
import { useRouter } from "next/navigation";
import { useMe, usePatchMe } from "@/lib/api-client/queries";
import { nextStep, type OnboardingStepId } from "./steps";
import { useOnboardingPath } from "./use-path";

/** Records a skipped step (the setup checklist offers it later) and moves on. */
export function useSkip(step: OnboardingStepId) {
  const router = useRouter();
  const me = useMe();
  const patch = usePatchMe();
  const path = useOnboardingPath();
  return async () => {
    const skipped = new Set(me.data?.prefs.skippedOnboardingSteps ?? []);
    skipped.add(step);
    await patch.mutateAsync({ prefs: { skippedOnboardingSteps: [...skipped] } }).catch(() => undefined);
    router.push(`/app/onboarding/${nextStep(step, path)}`);
  };
}
