"use client";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { invalidatePlanning } from "@/lib/api-client/queries";
import { useWebworkReady } from "@/lib/extension/use-webwork-ready";
import { WEBWORK_SYNC_KEY, syncWebwork } from "@/lib/extension/webwork-sync";

/** At most one sync per 10 minutes from app loads. */
const EVERY_MS = 10 * 60 * 1000;

function lastSync(): number {
  try {
    return Number(localStorage.getItem(WEBWORK_SYNC_KEY) ?? 0);
  } catch {
    return 0;
  }
}

/**
 * Keeps WebWork fresh while the app is open: when the extension is installed and Moodle is
 * connected (submitted tracking), re-reads the WebWork set lists and scores on app load, at
 * most every 10 minutes, quietly. The extension never syncs by itself, so nothing is read while
 * the app is closed. WebWork has no calendar export, so the extension is the only way its
 * deadlines and progress update.
 */
export function WebworkAutoSync() {
  const { ready, semester } = useWebworkReady();
  const qc = useQueryClient();
  const ran = useRef(false);

  useEffect(() => {
    if (ran.current || !ready || !semester) return;
    if (Date.now() - lastSync() < EVERY_MS) return;
    // Once per app load; it runs to the end even if this component re-renders or remounts.
    ran.current = true;
    syncWebwork(semester)
      .then((r) => {
        if (r.status === "ok") invalidatePlanning(qc);
      })
      .catch(() => undefined);
  }, [ready, semester, qc]);

  return null;
}
