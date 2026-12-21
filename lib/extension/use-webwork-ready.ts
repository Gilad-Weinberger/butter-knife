"use client";
import { useActiveSemester, useFeeds } from "@/lib/api-client/queries";
import { useExtension } from "./use-extension";

/**
 * Whether WebWork can sync from this browser: the extension is installed and Moodle is
 * connected (submitted tracking) for the active semester. Shared by the auto sync and the
 * sidebar's refresh button.
 */
export function useWebworkReady(): { ready: boolean; installed: boolean; semester: string | null } {
  const ext = useExtension();
  const semester = useActiveSemester();
  const feeds = useFeeds();
  const hasMoodle = feeds.data?.some((f) => f.kind === "moodle_ws" && f.semester === semester && f.status !== "broken" && f.status !== "expired") ?? false;
  const installed = ext.installed === true;
  return { ready: installed && !!semester && hasMoodle, installed, semester };
}
