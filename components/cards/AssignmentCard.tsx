"use client";
import { CalendarPlus, ChevronDown, GripVertical, Target } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { useSendState } from "@/components/item/use-send-state";
import { CourseDot } from "@/components/ui/CourseDot";
import { courseVars } from "@/components/ui/course-style";
import { InkTag } from "@/components/ui/InkTag";
import { STATUS_VARS, StatusPill } from "@/components/ui/StatusPill";
import { describeDue, formatMinutes } from "@/lib/format";
import { useUi } from "@/lib/stores/ui";
import type { Item } from "@/shared/contracts/planning";
import { itemIcon, sourceIcon } from "@/shared/domain/item-icon";
import { STATUSES, STATUS_SHORTCUT, type Status } from "@/shared/domain/status";

/**
 * Controls inside a card must not start FullCalendar's delegated drag. Its listener sits on
 * document.body, which a native event reaches before React's root listener, so the stop has
 * to be a native listener on the control itself.
 */
const DRAG_EVENTS = ["pointerdown", "mousedown", "touchstart"] as const;
const noDragRef = (el: HTMLElement | null) => {
  if (!el) return;
  const halt = (e: Event) => e.stopPropagation();
  for (const t of DRAG_EVENTS) el.addEventListener(t, halt);
  return () => {
    for (const t of DRAG_EVENTS) el.removeEventListener(t, halt);
  };
};

/**
 * A sidebar card (PRD §6.2). Draggable onto the calendar (FullCalendar reads the
 * data-* attributes). Keyboard: Enter opens, Shift+Enter schedules, 1–5 set status.
 */
export function AssignmentCard({ item, suggestedMinutes = 90 }: { item: Item; suggestedMinutes?: number }) {
  const t = useTranslations("card");
  const locale = useLocale();
  const openPeek = useUi((s) => s.openPeek);
  const openSchedule = useUi((s) => s.openSchedule);
  const { send } = useSendState(item.kind, item.id, item.version);
  const due = describeDue(item.dueAt, locale);
  const overdue = due.tone === "overdue" && item.status !== "submitted";
  const done = item.status === "submitted";
  const ref = { kind: item.kind, id: item.id };
  const courseName = item.course ? (locale === "en" && item.course.nameEn ? item.course.nameEn : item.course.nameHe) : null;
  const estimateMin = item.estimateHours ? item.estimateHours * 60 : null;
  const plannedPct = estimateMin ? Math.min(100, Math.round((item.plannedMinutes / estimateMin) * 100)) : null;
  const glyph = sourceIcon(item.source);
  // WebWork sets synced by the extension: progress and status come from WebWork only.
  const synced = item.progressSynced;

  return (
    <article
      data-ref-kind={item.kind}
      data-ref-id={item.id}
      data-title={item.title}
      data-minutes={suggestedMinutes}
      data-color={item.course?.colorIndex ?? ""}
      onKeyDown={(e) => {
        if (e.key === "Enter" && e.shiftKey) {
          e.preventDefault();
          openSchedule(ref);
        } else if (!synced && /^[1-5]$/.test(e.key) && !e.metaKey && !e.ctrlKey && !e.altKey) {
          const status = STATUSES.find((s) => STATUS_SHORTCUT[s] === Number(e.key));
          if (status && status !== item.status) void send({ status });
        }
      }}
      style={courseVars(item.course?.colorIndex)}
      className={`cfpp-draggable group relative flex min-w-0 cursor-grab gap-2 rounded-tile p-3 ps-4 shadow-sm transition-[box-shadow,transform] duration-(--dur-fast) hover:shadow-md has-[.cfpp-card-open:focus-visible]:shadow-(--focus-ring) active:cursor-grabbing ${
        overdue ? "bg-overdue-tint" : "bg-surface"
      } ${done ? "opacity-70" : ""} ${item.removed ? "opacity-60" : ""}`}
    >
      <span aria-hidden className="absolute inset-y-2 start-1.5 w-1 rounded-pill bg-(--c-bar)" />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5 text-meta text-muted">
          {item.course ? (
            <>
              <CourseDot index={item.course.colorIndex} className="sr-only" />
              <span className="truncate">{courseName}</span>
            </>
          ) : (
            <span>{t("personal")}</span>
          )}
          <span className="ms-auto flex shrink-0 gap-1">
            {glyph && <InkTag caseless>{t(`source.${item.source as "moodle" | "grpp" | "webwork"}`)}</InkTag>}
            {item.movedAt && <InkTag tone="accent">{t("moved")}</InkTag>}
            {item.extended && <InkTag tone="sky">{t("extended")}</InkTag>}
            {item.removed && <InkTag>{t("removed")}</InkTag>}
          </span>
        </div>
        {/* The title button covers the whole card (::after), so the card itself is not a nested interactive control. */}
        <button
          type="button"
          onClick={() => openPeek(ref)}
          aria-label={`${item.title}${courseName ? `, ${courseName}` : ""}${due.text ? `, ${due.text}` : ""}, ${t(`statusLabel.${item.status}`)}`}
          className={`cfpp-card-open mt-0.5 line-clamp-2 block w-full cursor-grab text-start font-semibold outline-none after:absolute after:inset-0 after:content-[''] active:cursor-grabbing ${done ? "line-through decoration-1" : ""}`}
          dir="auto"
        >
          <span aria-hidden className="me-1.5 inline-block not-italic no-underline">
            {glyph ?? itemIcon(item.id, item.course?.number)}
          </span>
          {item.title}
        </button>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-meta">
          {due.text && (
            <time dateTime={item.dueAt ?? undefined} className={overdue ? "font-bold text-overdue-ink" : due.tone === "soon" ? "font-semibold text-ink" : "text-muted"}>
              {overdue ? t("overdue", { when: due.text }) : due.text}
            </time>
          )}
          {synced && item.successRate !== null && (
            <span className="ms-auto inline-flex items-center gap-0.5 font-mono text-muted" title={t("successRate", { pct: item.successRate })}>
              <Target aria-hidden className="size-3" />
              <span className="sr-only">{t("successRate", { pct: item.successRate })}</span>
              <span aria-hidden>{item.successRate}%</span>
            </span>
          )}
          <StatusMenu status={item.status} disabled={item.removed || synced} title={synced ? t("syncedFromWebwork") : undefined} onPick={(status) => void send({ status })} />
        </div>
        {plannedPct !== null && !done && (
          <div className="mt-2 flex items-center gap-2" title={t("planned", { planned: formatMinutes(item.plannedMinutes, locale) })}>
            <div className="h-1 flex-1 overflow-hidden rounded-pill bg-line">
              <div className="h-full rounded-pill bg-(--c-bar)" style={{ inlineSize: `${plannedPct}%` }} />
            </div>
            <span className="text-[0.625rem] text-muted">{t("plannedShort", { pct: plannedPct })}</span>
          </div>
        )}
      </div>
      <div className="flex flex-col items-center justify-between">
        <GripVertical className="size-4 text-subtle opacity-0 transition-opacity group-hover:opacity-100" aria-hidden />
        {!done && !item.removed && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              openSchedule(ref);
            }}
            className="relative z-10 grid size-7 place-items-center rounded-pill text-muted opacity-0 transition-opacity group-hover:opacity-100 group-has-[.cfpp-card-open:focus-visible]:opacity-100 hover:bg-paper focus-visible:opacity-100"
            aria-label={t("schedule")}
            title={t("schedule")}
          >
            <CalendarPlus className="size-4" />
          </button>
        )}
      </div>
    </article>
  );
}

/** The status select: pick any status without opening the item. */
function StatusMenu({ status, disabled, title, onPick }: { status: Status; disabled: boolean; title?: string; onPick: (s: Status) => void }) {
  const t = useTranslations("card");
  const ts = useTranslations("status");
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    // Capture phase: card controls stop propagation, and another card's click must still close this one.
    const onDown = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("pointerdown", onDown, true);
    return () => document.removeEventListener("pointerdown", onDown, true);
  }, [open]);
  return (
    <div
      ref={(el) => {
        ref.current = el;
        return noDragRef(el);
      }}
      data-no-drag
      onKeyDown={(e) => {
        e.stopPropagation(); // keep the card's 1–5 / Enter shortcuts and the global ones out of the menu
        if (e.key === "Escape") setOpen(false);
      }}
      // Open: above the next cards' controls (z-10), which come later in the DOM.
      className={`relative ms-auto ${open ? "z-40" : "z-10"}`}
    >
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`${t("changeStatus")}: ${ts(status)}`}
        title={title}
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        className={`flex cursor-pointer items-center gap-0.5 rounded-pill pe-1.5 outline-none hover:brightness-95 focus-visible:shadow-(--focus-ring) disabled:cursor-default ${STATUS_VARS[status]}`}
      >
        <StatusPill status={status} />
        {!disabled && <ChevronDown aria-hidden className="size-3.5 shrink-0" />}
      </button>
      {open && (
        <ul role="menu" aria-label={t("changeStatus")} className="absolute end-0 top-full z-30 mt-1 grid min-w-40 gap-0.5 rounded-tile border border-line bg-surface p-1 shadow-md">
          {STATUSES.map((s) => (
            <li key={s} role="none">
              <button
                type="button"
                role="menuitemradio"
                aria-checked={s === status}
                onClick={() => {
                  setOpen(false);
                  if (s !== status) onPick(s);
                }}
                className="flex w-full items-center gap-2 rounded-[6px] px-1.5 py-1 hover:bg-paper aria-checked:bg-paper"
              >
                <StatusPill status={s} />
                <kbd className="ms-auto font-mono text-[0.625rem] text-subtle">{STATUS_SHORTCUT[s]}</kbd>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
