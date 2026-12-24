"use client";
import { create } from "zustand";
import { persist } from "zustand/middleware";

export type CalendarViewId = "day" | "week" | "month" | "agenda";
export type SidebarFilter = "all" | "overdue" | "week" | "unplanned" | "stuck" | "ignored";
/** `focus: "submit"` opens the popup at the part that sends files to Moodle. */
export type Peek = { kind: "assignment" | "task"; id: string; focus?: "submit" } | null;

/** Desktop sidebar width bounds (px). Dragging below the collapse threshold folds it to the rail. */
export const SIDEBAR_MIN = 280;
export const SIDEBAR_MAX = 560;
export const SIDEBAR_DEFAULT = 340;
export const SIDEBAR_COLLAPSE_AT = 200;
export const clampSidebarWidth = (w: number) => Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, Math.round(w)));

interface UiState {
  view: CalendarViewId;
  showWeekend: boolean;
  filter: SidebarFilter;
  collapsed: Record<string, boolean>;
  sidebarOpen: boolean; // tablet / mobile drawer
  sidebarCollapsed: boolean; // desktop: folded to the rail
  sidebarWidth: number; // desktop, px
  peek: Peek;
  /** Files are on their way to Moodle: the popup must not close. */
  peekLocked: boolean;
  searchOpen: boolean;
  scheduleFor: Peek; // the "schedule" popover (Shift+Enter)
  setView: (v: CalendarViewId) => void;
  toggleWeekend: () => void;
  setFilter: (f: SidebarFilter) => void;
  toggleGroup: (id: string) => void;
  setGroupCollapsed: (id: string, value: boolean) => void;
  setSidebarOpen: (open: boolean) => void;
  setSidebarCollapsed: (value: boolean) => void;
  setSidebarWidth: (px: number) => void;
  openPeek: (p: Peek) => void;
  setSearchOpen: (open: boolean) => void;
  setPeekLocked: (locked: boolean) => void;
  openSchedule: (p: Peek) => void;
}

/** v0 also stored the sidebar filter, whose values ("dueSoon", "done") no longer exist: drop it. */
export function migrateUi(persisted: unknown): Partial<UiState> {
  if (!persisted || typeof persisted !== "object") return {};
  const rest = { ...(persisted as Record<string, unknown>) };
  delete rest.filter;
  return rest as Partial<UiState>;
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
      sidebarCollapsed: false,
      sidebarWidth: SIDEBAR_DEFAULT,
      peek: null,
      peekLocked: false,
      searchOpen: false,
      scheduleFor: null,
      setView: (view) => set({ view }),
      toggleWeekend: () => set((s) => ({ showWeekend: !s.showWeekend })),
      setFilter: (filter) => set({ filter }),
      toggleGroup: (id) => set((s) => ({ collapsed: { ...s.collapsed, [id]: !s.collapsed[id] } })),
      setGroupCollapsed: (id, value) => set((s) => ({ collapsed: { ...s.collapsed, [id]: value } })),
      setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),
      setSidebarCollapsed: (sidebarCollapsed) => set({ sidebarCollapsed }),
      setSidebarWidth: (px) => set({ sidebarWidth: clampSidebarWidth(px) }),
      openPeek: (peek) => set((s) => (s.peekLocked ? s : { peek, scheduleFor: null })),
      setSearchOpen: (searchOpen) => set({ searchOpen }),
      setPeekLocked: (peekLocked) => set({ peekLocked }),
      openSchedule: (scheduleFor) => set({ scheduleFor }),
    }),
    {
      name: "cfpp-ui",
      // The filter is not kept: every visit starts on All, so nothing looks missing.
      partialize: (s) => ({ view: s.view, showWeekend: s.showWeekend, collapsed: s.collapsed, sidebarCollapsed: s.sidebarCollapsed, sidebarWidth: s.sidebarWidth }),
      version: 1,
      migrate: migrateUi,
    },
  ),
);
