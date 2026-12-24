"use client";
import { create } from "zustand";
import { nextTool, toolState, type RefreshTool, type Step } from "@/lib/refresh-progress";

/** How long a finished tool keeps its tick before the next name slides in, and how long the end shows. */
export const TICK_MS = 400;
export const END_MS = 1000;

/** A line of the sliding list: a tool, or the closing "Up to date". */
export type RefreshRow = RefreshTool | "upToDate";

interface RefreshState {
  steps: Step[];
  /** The names shown so far; the last one is on screen. */
  rows: RefreshRow[];
  phase: "idle" | "running" | "closing";
  /** One step per sync. False when a reload is already on: nothing starts then. */
  start: (tools: readonly RefreshTool[]) => boolean;
  finish: (step: number, ok: boolean) => void;
  /** Everything has settled: show the end, then close. */
  end: (ok: boolean) => void;
}

/**
 * The reload the student asked for. Kept here and not in a component: the open and the folded
 * sidebar show the same one, and leaving the page neither loses it nor leaves it stuck.
 */
export const useRefresh = create<RefreshState>()((set, get) => {
  const advance = () => {
    const { phase, rows, steps } = get();
    const shown = rows.at(-1);
    const next = nextTool(steps);
    if (phase !== "running" || !next || !shown || shown === "upToDate" || toolState(steps, shown) === "running") return;
    set({ rows: [...rows, next] });
  };
  return {
    steps: [],
    rows: [],
    phase: "idle",
    start: (tools) => {
      if (get().phase !== "idle" || tools.length === 0) return false;
      const steps: Step[] = tools.map((tool) => ({ tool, state: "running" }));
      set({ steps, rows: [nextTool(steps)!], phase: "running" });
      return true;
    },
    finish: (step, ok) => {
      if (get().phase !== "running") return;
      set((s) => ({ steps: s.steps.map((x, i) => (i === step ? { ...x, state: ok ? "done" : "failed" } : x)) }));
      setTimeout(advance, TICK_MS);
    },
    end: (ok) => {
      if (get().phase !== "running") return;
      // Nothing may look like it is still loading, even after an unexpected error.
      set((s) => ({ phase: "closing", steps: s.steps.map((x) => (x.state === "running" ? { ...x, state: "failed" } : x)) }));
      setTimeout(() => {
        if (ok) set((s) => ({ rows: [...s.rows, "upToDate"] }));
        setTimeout(() => set({ steps: [], rows: [], phase: "idle" }), END_MS);
      }, TICK_MS);
    },
  };
});
