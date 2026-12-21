"use client";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { PeekPanel, SchedulePopover } from "@/components/peek/PeekPanel";
import { GuestSidebar } from "@/components/sidebar/GuestSidebar";
import { Sidebar } from "@/components/sidebar/Sidebar";
import { SidebarRail } from "@/components/sidebar/SidebarRail";
import { SidebarResizer } from "@/components/sidebar/SidebarResizer";
import { Toaster } from "@/components/ui/Toaster";
import { useGuest } from "@/lib/guest";
import { useUi } from "@/lib/stores/ui";
import { ShortcutsDialog } from "./ShortcutsDialog";

// FullCalendar measures the DOM; render it on the client only.
const CalendarView = dynamic(() => import("@/components/calendar/CalendarView").then((m) => m.CalendarView), {
  ssr: false,
  loading: () => <div className="flex-1 animate-pulse rounded-card bg-surface shadow-sm" />,
});

type MobileTab = "tasks" | "calendar";

/** /app: sidebar + calendar on desktop; a drawer on tablet; tabs on mobile (PRD §6.6). */
export function HomeView() {
  const t = useTranslations("home");
  const { sidebarOpen, setSidebarOpen, sidebarCollapsed, setSidebarCollapsed, sidebarWidth, setView, peek, scheduleFor } = useUi();
  const panel = useRef<HTMLDivElement>(null);
  const [mobileTab, setMobileTab] = useState<MobileTab>("tasks");
  const [help, setHelp] = useState(false);
  const guest = useGuest();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.metaKey || e.ctrlKey || e.altKey || el?.closest("input, textarea, select, [contenteditable=true], [role=dialog]")) return;
      if (peek || scheduleFor) return;
      switch (e.key) {
        case "[":
          // Desktop: fold to the rail and back. Tablet: the drawer.
          if (window.matchMedia("(min-width: 64rem)").matches) setSidebarCollapsed(!sidebarCollapsed);
          else setSidebarOpen(!sidebarOpen);
          break;
        case "d":
          setView("day");
          break;
        case "w":
          setView("week");
          break;
        case "m":
          setView("month");
          break;
        case "a":
          setView("agenda");
          break;
        case "?":
          setHelp(true);
          break;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [peek, scheduleFor, sidebarOpen, setSidebarOpen, sidebarCollapsed, setSidebarCollapsed, setView]);
  const rail = !guest && sidebarCollapsed;

  return (
    <>
      <div className="flex min-h-0 flex-1 gap-3 pb-16 lg:pb-0">
        {/* Desktop: fixed column. Tablet: drawer. Mobile: the "Tasks" tab. */}
        {/* Desktop: a resizable column (width from the store) that folds to a rail. */}
        <div
          ref={panel}
          style={{ "--sb-w": `${sidebarWidth}px` } as CSSProperties}
          className={`min-h-0 w-full shrink-0 lg:relative lg:block ${guest ? "lg:w-[340px]" : rail ? "lg:w-14" : "lg:w-(--sb-w)"} ${mobileTab === "tasks" ? "block" : "hidden"} md:fixed md:inset-y-3 md:start-3 md:z-30 md:w-[360px] md:transition-transform lg:inset-auto lg:z-auto lg:h-full ${sidebarOpen ? "" : "md:max-lg:-translate-x-[110%] md:max-lg:rtl:translate-x-[110%]"} md:block`}
        >
          {guest ? (
            <GuestSidebar />
          ) : (
            <>
              <div className={`h-full ${rail ? "lg:hidden" : ""}`}>
                <Sidebar />
              </div>
              {rail && (
                <div className="hidden h-full lg:block">
                  <SidebarRail />
                </div>
              )}
              <SidebarResizer panel={panel} />
            </>
          )}
        </div>
        {sidebarOpen && <div className="fixed inset-0 z-20 hidden bg-ink/10 md:block lg:hidden" onClick={() => setSidebarOpen(false)} aria-hidden />}
        <div className={`min-h-0 min-w-0 flex-1 ${mobileTab === "calendar" ? "flex" : "hidden"} md:flex`}>
          <CalendarView />
        </div>
      </div>

      <nav aria-label={t("mobileNav")} className="fixed inset-x-3 bottom-3 z-20 flex gap-1 rounded-pill bg-ink p-1 shadow-lg md:hidden">
        {(["tasks", "calendar"] as const).map((x) => (
          <button key={x} type="button" aria-pressed={mobileTab === x} onClick={() => setMobileTab(x)} className="h-10 flex-1 rounded-pill text-meta font-semibold text-off-white aria-pressed:bg-surface aria-pressed:text-ink">
            {t(`tab.${x}`)}
          </button>
        ))}
      </nav>
      <button type="button" onClick={() => setSidebarOpen(true)} className="fixed bottom-4 start-4 z-20 hidden rounded-pill bg-ink px-4 py-2 text-meta font-semibold text-off-white shadow-lg md:block lg:hidden">
        {t("openSidebar")} <kbd className="font-mono opacity-70">[</kbd>
      </button>

      <PeekPanel />
      <SchedulePopover />
      <Toaster />
      {help && <ShortcutsDialog onClose={() => setHelp(false)} />}
    </>
  );
}
