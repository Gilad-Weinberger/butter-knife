"use client";
import { useTranslations } from "next-intl";
import { useRef, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import { SIDEBAR_COLLAPSE_AT, SIDEBAR_DEFAULT, SIDEBAR_MAX, SIDEBAR_MIN, clampSidebarWidth, useUi } from "@/lib/stores/ui";

const STEP = 16;

/** Where a drag ends up: collapsed below the threshold, otherwise a width within the bounds. */
export function resolveDrag(raw: number): { collapsed: true } | { collapsed: false; width: number } {
  return raw < SIDEBAR_COLLAPSE_AT ? { collapsed: true } : { collapsed: false, width: clampSidebarWidth(raw) };
}

/**
 * The drag handle on the sidebar's inline-end edge (desktop). Drag to resize between the min and
 * max width; dragging below the collapse threshold folds the sidebar to the rail, and dragging
 * the rail's edge out opens it again. Keyboard: arrows resize, Enter collapses / expands,
 * double-click resets the width.
 */
export function SidebarResizer({ panel }: { panel: RefObject<HTMLElement | null> }) {
  const t = useTranslations("sidebar");
  const { sidebarWidth, sidebarCollapsed, setSidebarWidth, setSidebarCollapsed } = useUi();
  const dragging = useRef(false);

  const widthAt = (clientX: number) => {
    const el = panel.current;
    if (!el) return null;
    const r = el.getBoundingClientRect();
    // The sidebar sits at the inline start: in RTL its free edge is on the left.
    return getComputedStyle(el).direction === "rtl" ? r.right - clientX : clientX - r.left;
  };

  const apply = (raw: number) => {
    const next = resolveDrag(raw);
    if (next.collapsed) {
      setSidebarCollapsed(true);
    } else {
      setSidebarCollapsed(false);
      setSidebarWidth(next.width);
    }
  };

  const end = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragging.current) return;
    dragging.current = false;
    e.currentTarget.releasePointerCapture(e.pointerId);
    document.body.style.removeProperty("cursor");
    document.body.style.removeProperty("user-select");
  };

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={t("resize")}
      aria-valuemin={SIDEBAR_MIN}
      aria-valuemax={SIDEBAR_MAX}
      aria-valuenow={sidebarCollapsed ? 0 : sidebarWidth}
      tabIndex={0}
      title={t("resizeHint")}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        dragging.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
        document.body.style.cursor = "col-resize";
        document.body.style.userSelect = "none";
      }}
      onPointerMove={(e) => {
        if (!dragging.current) return;
        const raw = widthAt(e.clientX);
        if (raw === null) return;
        // From the rail, only reopen once the drag passes the minimum width.
        if (sidebarCollapsed && raw < SIDEBAR_MIN) return;
        apply(raw);
      }}
      onPointerUp={end}
      onPointerCancel={end}
      onDoubleClick={() => {
        setSidebarCollapsed(false);
        setSidebarWidth(SIDEBAR_DEFAULT);
      }}
      onKeyDown={(e) => {
        const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
        const grow = rtl ? "ArrowLeft" : "ArrowRight";
        const shrink = rtl ? "ArrowRight" : "ArrowLeft";
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          setSidebarCollapsed(!sidebarCollapsed);
        } else if (e.key === grow) {
          e.preventDefault();
          if (sidebarCollapsed) setSidebarCollapsed(false);
          else setSidebarWidth(sidebarWidth + STEP);
        } else if (e.key === shrink) {
          e.preventDefault();
          if (!sidebarCollapsed) apply(sidebarWidth === SIDEBAR_MIN ? 0 : Math.max(SIDEBAR_MIN, sidebarWidth - STEP));
        }
      }}
      className="group absolute inset-y-0 -end-2 z-10 hidden w-3 cursor-col-resize touch-none outline-none lg:block"
    >
      <span
        aria-hidden
        className="absolute inset-y-6 start-1/2 w-0.5 -translate-x-1/2 rounded-pill bg-transparent transition-colors group-hover:bg-line group-focus-visible:bg-ink group-active:bg-ink rtl:translate-x-1/2"
      />
    </div>
  );
}
