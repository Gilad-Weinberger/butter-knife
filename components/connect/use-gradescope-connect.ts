"use client";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { invalidatePlanning, qk } from "@/lib/api-client/queries";
import { syncGradescope, type GradescopeSyncResult } from "@/lib/extension/gradescope-sync";

/** Connecting Gradescope, shared by onboarding and its plugin page: one sync, opening a sign-in tab if needed. */
export function useGradescopeConnect(semester: string | null) {
  const qc = useQueryClient();
  const [state, setState] = useState<GradescopeSyncResult | "running" | null>(null);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  const run = async (): Promise<GradescopeSyncResult | null> => {
    if (!semester) return null;
    abort.current?.abort();
    const ctrl = new AbortController();
    abort.current = ctrl;
    setState("running");
    let result: GradescopeSyncResult;
    try {
      result = await syncGradescope(semester, { connect: true, signIn: true, signal: ctrl.signal });
    } catch {
      if (abort.current !== ctrl) return null; // replaced by a newer run
      result = { status: ctrl.signal.aborted ? "closed" : "failed" };
    }
    setState(result);
    void qc.invalidateQueries({ queryKey: qk.feeds });
    if (result.status === "ok") invalidatePlanning(qc);
    return result;
  };
  return { state, run, cancel: () => abort.current?.abort() };
}

/** The message key (plugins.gradescope.error.*) for a run that didn't work. */
export function gradescopeError(state: GradescopeSyncResult | "running" | null): "closed" | "timeout" | "failed" | "oldExtension" | null {
  if (state === null || state === "running" || state.status === "ok") return null;
  if (state.status === "closed" || state.status === "signed-out") return "closed";
  if (state.status === "timeout") return "timeout";
  return state.status === "old-extension" ? "oldExtension" : "failed";
}
