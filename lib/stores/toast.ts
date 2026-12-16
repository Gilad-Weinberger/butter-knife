"use client";
import { create } from "zustand";

export interface Toast {
  id: number;
  message: string;
  undo?: () => Promise<void> | void;
  tone?: "default" | "error";
}

interface ToastState {
  toasts: Toast[];
  push: (t: Omit<Toast, "id">) => number;
  dismiss: (id: number) => void;
  /** Runs the newest undo, if any (⌘Z / Ctrl+Z). */
  undoLast: () => boolean;
}

let seq = 0;
const UNDO_MS = 6000;

export const useToasts = create<ToastState>()((set, get) => ({
  toasts: [],
  push: (t) => {
    const id = ++seq;
    set((s) => ({ toasts: [...s.toasts.slice(-2), { ...t, id }] }));
    setTimeout(() => get().dismiss(id), t.undo ? UNDO_MS : 4000);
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

export const toast = (message: string, undo?: Toast["undo"]) => useToasts.getState().push({ message, undo });
export const toastError = (message: string) => useToasts.getState().push({ message, tone: "error" });
