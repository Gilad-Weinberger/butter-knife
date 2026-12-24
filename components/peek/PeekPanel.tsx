"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { ItemView } from "@/components/item/ItemView";
import { SuggestedSlots } from "@/components/item/SuggestedSlots";
import { useItem } from "@/lib/api-client/queries";
import { useUi } from "@/lib/stores/ui";
import { useTranslations } from "next-intl";

const FOCUSABLE = "a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), summary, [tabindex]:not([tabindex='-1'])";

/**
 * The peek: a popup in the middle of the screen, full screen on phones. Esc, a press outside or the
 * X closes it, ⌘↵ opens the full page. Focus moves in, stays in, and returns to what opened it.
 * Not a native <dialog>: toasts and the schedule popover would end up behind it.
 */
export function PeekPanel() {
  const router = useRouter();
  const t = useTranslations("common");
  const { peek, openPeek, peekLocked } = useUi();
  const item = useItem(peek?.kind ?? "assignment", peek?.id ?? null);
  const panel = useRef<HTMLDivElement>(null);
  const pressedOutside = useRef(false);
  const kind = peek?.kind;
  const id = peek?.id;

  useEffect(() => {
    if (!id) return;
    const opener = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    return () => opener?.focus?.();
  }, [kind, id]);

  useEffect(() => {
    if (!id) return;
    const onKey = (e: KeyboardEvent) => {
      const box = panel.current;
      if (!box || e.defaultPrevented) return;
      // The schedule popover opens above this one and handles its own keys.
      if (useUi.getState().scheduleFor) return;
      if (e.key === "Tab") {
        const all = [...box.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((x) => x.getClientRects().length > 0);
        const first = all[0];
        const last = all.at(-1);
        const at = document.activeElement;
        const inside = box.contains(at) && at !== box;
        if (!first || !last) return e.preventDefault();
        if (e.shiftKey ? !inside || at === first : !box.contains(at) || at === last) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
        }
        return;
      }
      if (peekLocked) return;
      if (e.key === "Escape") openPeek(null);
      if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        router.push(`/app/${kind === "assignment" ? "a" : "t"}/${id}`);
        openPeek(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [kind, id, openPeek, peekLocked, router]);

  if (!peek) return null;
  return (
    <div
      // Above the page's header, so nothing behind can be pressed.
      className="fixed inset-0 z-40 grid place-items-center bg-ink/30 sm:p-4"
      onPointerDown={(e) => (pressedOutside.current = e.target === e.currentTarget)}
      // Only a press that also started outside: selecting text and letting go out here isn't one.
      onClick={(e) => e.target === e.currentTarget && pressedOutside.current && openPeek(null)}
    >
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={item.data?.title ?? t("loading")}
        tabIndex={-1}
        className="peek-in flex h-dvh w-full flex-col overflow-hidden bg-surface shadow-lg outline-none sm:h-auto sm:max-h-[85dvh] sm:max-w-xl sm:rounded-card"
      >
        <ItemView key={`${peek.kind}-${peek.id}-${peek.focus ?? ""}`} kind={peek.kind} id={peek.id} mode="peek" submit={peek.focus === "submit"} onClose={() => openPeek(null)} />
      </div>
    </div>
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
