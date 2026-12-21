"use client";
import { useActiveSemester, useFeeds, useMe } from "@/lib/api-client/queries";
import type { OnboardingNeeds, OnboardingPath } from "./steps";

/** The path the student picked on the method step (saved in their prefs). Until then: "without". */
export function useOnboardingPath(): OnboardingPath {
  const me = useMe();
  return me.data?.prefs.onboardingPath ?? "without";
}

/**
 * The path, plus what is still missing for this semester (the "with" path shows the manual
 * Moodle / GR++ step only for those). GR++ isn't missing once skipped ("I don't take CS courses").
 */
export function useOnboardingFlow(): { path: OnboardingPath; needs: OnboardingNeeds } {
  const me = useMe();
  const feeds = useFeeds();
  const semester = useActiveSemester();
  const path = me.data?.prefs.onboardingPath ?? "without";
  const live = (kinds: string[]) => (feeds.data ?? []).some((f) => kinds.includes(f.kind) && f.semester === semester && f.status !== "broken" && f.status !== "expired");
  const skipped = me.data?.prefs.skippedOnboardingSteps ?? [];
  if (!feeds.data) return { path, needs: { moodle: false, grpp: false } };
  return { path, needs: { moodle: !live(["moodle_ws", "moodle"]), grpp: !live(["grpp"]) && !skipped.includes("grpp") } };
}
