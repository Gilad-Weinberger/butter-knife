"use client";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { invalidatePlanning } from "@/lib/api-client/queries";
import { gradescopeDue } from "@/lib/extension/gradescope-last-sync";
import { syncGradescope } from "@/lib/extension/gradescope-sync";
import { useGradescopeReady } from "@/lib/extension/use-gradescope-ready";

/** Re-reads Gradescope when the app opens, at most every 6 hours, quietly, and only once it is connected. Never opens a tab. */
export function GradescopeAutoSync() {
  const { ready, semester } = useGradescopeReady();
  const qc = useQueryClient();
  const ran = useRef(false);
  useEffect(() => {
    if (ran.current || !ready || !semester || !gradescopeDue()) return;
    ran.current = true;
    syncGradescope(semester)
      .then((r) => {
        if (r.status === "ok") invalidatePlanning(qc);
      })
      .catch(() => undefined);
  }, [ready, semester, qc]);
  return null;
}
