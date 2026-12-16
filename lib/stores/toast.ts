"use client";
import { create } from "zustand";

export interface Toast {
  id: number;
  message: string;
  undo?: () => Promise<void> | void;
  tone?: "default" | "error";
  /** Not drawn on screen: announced to screen readers, and its undo still answers ⌘Z / Ctrl+Z. */
  quiet?: boolean;
}

interface ToastState {
  toasts: Toast[];
  push: (t: Omit<Toast, "id">) => number;
  dismiss: (id: number) => void;
  /** Runs the newest undo, if any (⌘Z / Ctrl+Z). */
  undoLast: () => boolean;
}

let seq = 0;
export const UNDO_MS = 3000;

export const useToasts = create<ToastState>()((set, get) => ({
  toasts: [],
  push: (t) => {
    const id = ++seq;
    // Keep at most 3 of each kind, so a burst of quiet announcements never pushes out a visible toast.
    const quiet = !!t.quiet;
    set((s) => {
      const same = s.toasts.filter((x) => !!x.quiet === quiet).slice(-2);
      const other = s.toasts.filter((x) => !!x.quiet !== quiet);
      return { toasts: [...other, ...same, { ...t, id }].sort((a, b) => a.id - b.id) };
    });
    setTimeout(() => get().dismiss(id), t.undo ? UNDO_MS : 2000);
    return id;
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
  undoLast: () => {
    const last = [...get().toasts].reverse().find((t) => t.undo);
    if (!last?.undo) return false;
    void last.undo();
    get().dismiss(last.id);
    return true;
  },
}));

/** A visible toast: for major actions (deletes). */
export const toast = (message: string, undo?: Toast["undo"]) => useToasts.getState().push({ message, undo });
/** A quiet confirmation for routine actions: screen readers hear it, ⌘Z / Ctrl+Z undoes it, nothing pops up. */
export const announce = (message: string, undo?: Toast["undo"]) => useToasts.getState().push({ message, undo, quiet: true });
export const toastError = (message: string) => useToasts.getState().push({ message, tone: "error" });
