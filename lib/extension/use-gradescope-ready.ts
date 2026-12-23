"use client";
import { useActiveSemester, useFeeds } from "@/lib/api-client/queries";
import { GRADESCOPE_ENABLED } from "@/shared/gradescope-switch";
import { useExtension } from "./use-extension";

/** Whether Gradescope is connected this semester, and can sync from this browser (the extension is installed). Never ready while it is switched off. */
export function useGradescopeReady(): { ready: boolean; connected: boolean; installed: boolean; loaded: boolean; semester: string | null } {
  const ext = useExtension();
  const semester = useActiveSemester();
  const feeds = useFeeds();
  const connected = feeds.data?.some((f) => f.kind === "gradescope" && f.semester === semester) ?? false;
  const installed = ext.installed === true;
  return { ready: GRADESCOPE_ENABLED && installed && connected && semester !== null, connected, installed, loaded: feeds.data !== undefined, semester };
}
