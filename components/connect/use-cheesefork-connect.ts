"use client";
import { useEffect, useRef, useState } from "react";
import { useCreateFeed } from "@/lib/api-client/queries";
import { ExtensionError, captureCheeseforkLink } from "@/lib/extension/bridge";

/** Why it didn't work: the message keys of onboarding.cheesefork.auto.error. */
export type CheeseforkProblem = "empty" | "otherSemester" | "closed" | "timeout" | "oldExtension" | "failed";
export type CheeseforkState = "running" | "ok" | CheeseforkProblem | null;

/**
 * Connecting CheeseFork through the extension, shared by onboarding and its plugin page: CheeseFork
 * opens in a tab, the extension reads the calendar link there, and the link goes to the server like
 * a pasted one (replacing the semester's old link). Running it again picks up schedule changes.
 */
export function useCheeseforkConnect(semester: string | null) {
  const create = useCreateFeed();
  const [state, setState] = useState<CheeseforkState>(null);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  const attempt = async (term: string, signal: AbortSignal): Promise<"ok" | CheeseforkProblem> => {
    const out = await captureCheeseforkLink(term, signal);
    if (out.kind === "timeout" || out.kind === "closed") return out.kind;
    if (out.kind === "data") {
      const reason = (out.data as { reason?: unknown } | null)?.reason;
      return reason === "empty" ? "empty" : reason === "other_semester" ? "otherSemester" : "failed";
    }
    const res = await create.mutateAsync({ kind: "cheesefork", url: out.link, semester: term });
    return res.firstSync.result === "failed" ? "failed" : "ok";
  };

  const run = async (): Promise<CheeseforkState> => {
    if (!semester) return null;
    abort.current?.abort();
    const ctrl = new AbortController();
    abort.current = ctrl;
    setState("running");
    let result: "ok" | CheeseforkProblem;
    try {
      result = await attempt(semester, ctrl.signal);
    } catch (e) {
      if (abort.current !== ctrl) return null; // replaced by a newer run
      result = ctrl.signal.aborted ? "closed" : e instanceof ExtensionError && e.code === "bad_request" ? "oldExtension" : "failed";
    }
    setState(result);
    return result;
  };
  return { state, run, cancel: () => abort.current?.abort() };
}

export function cheeseforkProblem(state: CheeseforkState): CheeseforkProblem | null {
  return state === null || state === "running" || state === "ok" ? null : state;
}
