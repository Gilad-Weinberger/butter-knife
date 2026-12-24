"use client";
import { useActiveSemester, useFeeds, useMe } from "@/lib/api-client/queries";
import { needsReconnect, pluginFeeds, selectedTools } from "@/shared/domain/plugins";
import { MANUAL_TOOLS, type OnboardingFlow } from "./steps";

/**
 * The student's way through onboarding, from their saved answers: the path (until the method step:
 * "without"), the tools they picked, and which of those are still missing this semester. A tool
 * isn't missing once skipped.
 */
export function useOnboardingFlow(): OnboardingFlow {
  const me = useMe();
  const feeds = useFeeds();
  const semester = useActiveSemester();
  const path = me.data?.prefs.onboardingPath ?? "without";
  const tools = selectedTools(me.data?.prefs.onboardingTools, me.data?.faculties ?? []);
  const skipped = me.data?.prefs.skippedOnboardingSteps ?? [];
  const list = feeds.data;
  const needs = list ? MANUAL_TOOLS.filter((id) => tools.includes(id) && !skipped.includes(id) && !pluginFeeds(id, list, semester).some((f) => !needsReconnect(f.status))) : [];
  return { path, tools, needs };
}
