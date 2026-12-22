"use client";
import { useActiveSemester, useFeeds } from "@/lib/api-client/queries";
import { useExtension } from "./use-extension";
import { useWebworkSwitch } from "./use-webwork-switch";

/**
 * Whether WebWork can sync from this browser: the extension is installed and Moodle is
 * connected (submitted tracking) for the active semester, and the student didn't disconnect it. Shared by the auto sync and the
 * sidebar's refresh button.
 */
export function useWebworkReady(): { ready: boolean; hasMoodle: boolean; installed: boolean; semester: string | null } {
  const ext = useExtension();
  const semester = useActiveSemester();
  const feeds = useFeeds();
  const hasMoodle = feeds.data?.some((f) => f.kind === "moodle_ws" && f.semester === semester && f.status !== "broken" && f.status !== "expired") ?? false;
  const { off } = useWebworkSwitch();
  const installed = ext.installed === true;
  return { ready: installed && !!semester && hasMoodle && !off, hasMoodle, installed, semester };
}
