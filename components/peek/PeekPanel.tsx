"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { ItemView } from "@/components/item/ItemView";
import { SuggestedSlots } from "@/components/item/SuggestedSlots";
import { useItem } from "@/lib/api-client/queries";
import { useUi } from "@/lib/stores/ui";
import { useTranslations } from "next-intl";

/**
 * The peek: a side sheet on desktop, a 70% sheet on tablet, full screen on
 * mobile (PRD §6.2). Esc or a click outside closes, ⌘↵ opens the full page. Focus moves in and
 * returns to the card that opened it.
 */
export function PeekPanel() {
  const router = useRouter();
  const { peek, openPeek } = useUi();
  const panel = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!peek) return;
    opener.current = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") openPeek(null);
      if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        router.push(`/app/${peek.kind === "assignment" ? "a" : "t"}/${peek.id}`);
        openPeek(null);
      }
    };
    // A press outside closes it. Not on a sidebar card (that card's click swaps the peek instead)
    // or inside another dialog, menu or popover (status menu, schedule popover, toasts).
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Element | null;
      if (!target || panel.current?.contains(target)) return;
      if (target.closest("[data-ref-id], [role='dialog'], [role='menu'], [role='listbox'], [role='alertdialog'], [role='status'], nextjs-portal")) return;
      openPeek(null);
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointerDown, true);
      opener.current?.focus?.();
    };
  }, [peek, openPeek, router]);

  if (!peek) return null;
  return (
    <>
      <div className="fixed inset-0 z-30 bg-ink/10 lg:hidden" onClick={() => openPeek(null)} aria-hidden />
      <div
        ref={panel}
        role="dialog"
        aria-modal="false"
        aria-label="peek"
        tabIndex={-1}
        className="peek-in fixed inset-x-0 bottom-0 z-40 h-[92dvh] overflow-y-auto rounded-t-card bg-surface shadow-lg outline-none md:h-[70dvh] lg:inset-y-3 lg:end-3 lg:start-auto lg:h-auto lg:w-[440px] lg:rounded-card"
      >
        <ItemView key={`${peek.kind}-${peek.id}`} kind={peek.kind} id={peek.id} mode="peek" onClose={() => openPeek(null)} />
      </div>
    </>
  );
}

/** Shift+Enter on a card: pick one of the suggested slots (PRD §5.5). */
export function SchedulePopover() {
  const t = useTranslations("slots");
  const { scheduleFor, openSchedule } = useUi();
  const item = useItem(scheduleFor?.kind ?? "assignment", scheduleFor?.id ?? null);
  useEffect(() => {
    if (!scheduleFor) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && openSchedule(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [scheduleFor, openSchedule]);
  if (!scheduleFor) return null;
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-ink/20 p-4" onClick={() => openSchedule(null)}>
      <div role="dialog" aria-modal="true" aria-labelledby="schedule-title" className="w-full max-w-sm rounded-card bg-surface p-5 shadow-lg" onClick={(e) => e.stopPropagation()}>
        <h2 id="schedule-title" className="font-display text-title font-black">
          {t("title")}
        </h2>
        <p className="mt-1 truncate text-meta text-muted" dir="auto">
          {item.data?.title}
        </p>
        <div className="mt-4">
          <SuggestedSlots kind={scheduleFor.kind} id={scheduleFor.id} autoFocus onScheduled={() => openSchedule(null)} />
        </div>
      </div>
    </div>
  );
}
