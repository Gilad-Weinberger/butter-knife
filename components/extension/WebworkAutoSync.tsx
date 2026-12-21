"use client";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { qk, useActiveSemester, useFeeds } from "@/lib/api-client/queries";
import { useExtension } from "@/lib/extension/use-extension";
import { WEBWORK_SYNC_KEY, syncWebwork } from "@/lib/extension/webwork-sync";

const EVERY_MS = 6 * 60 * 60 * 1000;

function lastSync(): number {
  try {
    return Number(localStorage.getItem(WEBWORK_SYNC_KEY) ?? 0);
  } catch {
    return 0;
  }
}

/**
 * Keeps WebWork fresh while the app is open: when the extension is installed and Moodle is
 * connected (submitted tracking), re-reads the WebWork set lists at most every 6 hours, quietly.
 * WebWork has no calendar export, so this (and onboarding) is the only way its deadlines update.
 */
export function WebworkAutoSync() {
  const ext = useExtension();
  const semester = useActiveSemester();
  const feeds = useFeeds();
  const qc = useQueryClient();
  const ran = useRef(false);
  const hasMoodle = feeds.data?.some((f) => f.kind === "moodle_ws" && f.semester === semester && f.status !== "broken" && f.status !== "expired") ?? false;

  useEffect(() => {
    if (ran.current || !ext.installed || !semester || !hasMoodle) return;
    if (Date.now() - lastSync() < EVERY_MS) return;
    // Once per app load; it runs to the end even if this component re-renders or remounts.
    ran.current = true;
    syncWebwork(semester)
      .then((r) => {
        if (r.status === "ok") void qc.invalidateQueries({ queryKey: qk.items });
      })
      .catch(() => undefined);
  }, [ext.installed, semester, hasMoodle, qc]);

  return null;
}
