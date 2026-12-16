"use client";
import { create } from "zustand";
import { persist } from "zustand/middleware";

export type CalendarViewId = "day" | "week" | "month" | "agenda";
export type SidebarFilter = "all" | "dueSoon" | "unplanned" | "stuck" | "done";
export type Peek = { kind: "assignment" | "task"; id: string } | null;

interface UiState {
  view: CalendarViewId;
  showWeekend: boolean;
  filter: SidebarFilter;
  collapsed: Record<string, boolean>;
  sidebarOpen: boolean; // tablet / mobile drawer
  peek: Peek;
  scheduleFor: Peek; // the "schedule" popover (Shift+Enter)
  setView: (v: CalendarViewId) => void;
  toggleWeekend: () => void;
  setFilter: (f: SidebarFilter) => void;
  toggleGroup: (id: string) => void;
  setSidebarOpen: (open: boolean) => void;
  openPeek: (p: Peek) => void;
  openSchedule: (p: Peek) => void;
}

/** UI-only state, persisted to localStorage (never sent to the server). */
export const useUi = create<UiState>()(
  persist(
    (set) => ({
      view: "week",
      showWeekend: false,
      filter: "all",
      collapsed: {},
      sidebarOpen: false,
      peek: null,
      scheduleFor: null,
      setView: (view) => set({ view }),
      toggleWeekend: () => set((s) => ({ showWeekend: !s.showWeekend })),
      setFilter: (filter) => set({ filter }),
      toggleGroup: (id) => set((s) => ({ collapsed: { ...s.collapsed, [id]: !s.collapsed[id] } })),
      setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),
      openPeek: (peek) => set({ peek, scheduleFor: null }),
      openSchedule: (scheduleFor) => set({ scheduleFor }),
    }),
    {
      name: "cfpp-ui",
      partialize: (s) => ({ view: s.view, showWeekend: s.showWeekend, filter: s.filter, collapsed: s.collapsed }),
    },
  ),
);
