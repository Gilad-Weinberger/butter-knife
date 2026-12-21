"use client";
import { useMe } from "@/lib/api-client/queries";
import type { OnboardingPath } from "./steps";

/** The path the student picked on the method step (saved in their prefs). Until then: "without". */
export function useOnboardingPath(): OnboardingPath {
  const me = useMe();
  return me.data?.prefs.onboardingPath ?? "without";
}
