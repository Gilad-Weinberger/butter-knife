"use client";
import { CalendarPlus, ChevronDown, ExternalLink, Eye, EyeOff, GripVertical, Target } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { useOpenLink } from "@/components/item/use-open-link";
import { useSendState } from "@/components/item/use-send-state";
import { CourseDot } from "@/components/ui/CourseDot";
import { courseVars } from "@/components/ui/course-style";
import { InkTag } from "@/components/ui/InkTag";
import { STATUS_VARS, StatusPill } from "@/components/ui/StatusPill";
import { describeDue, formatMinutes } from "@/lib/format";
import { useUi } from "@/lib/stores/ui";
import type { Item } from "@/shared/contracts/planning";
import { itemIcon, sourceIcon } from "@/shared/domain/item-icon";
import { isNamedSite, primaryLink } from "@/shared/domain/item-link";
import { PartsStrip } from "./PartsStrip";
import { IGNORED, STATUS_SHORTCUT, WORK_STATUSES, statusForProgress, type Status } from "@/shared/domain/status";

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
  // The card whose peek is open gets an ink outline (PRD §6.2 "Selected").
  const selected = useUi((s) => s.peek?.id === item.id);
  const { send } = useSendState(item.kind, item.id, item.version);
  const due = describeDue(item.dueAt, locale);
  const done = item.status === "submitted";
  const ignored = item.status === IGNORED;
  const overdue = due.tone === "overdue" && !done && !ignored;
  const ref = { kind: item.kind, id: item.id };
  const courseName = item.course ? (locale === "en" && item.course.nameEn ? item.course.nameEn : item.course.nameHe) : null;
  const estimateMin = item.estimateHours ? item.estimateHours * 60 : null;
  const plannedPct = estimateMin ? Math.min(100, Math.round((item.plannedMinutes / estimateMin) * 100)) : null;
  const glyph = sourceIcon(item.source);
  // WebWork sets synced by the extension: the status comes from WebWork only.
  const synced = item.progressSynced;
  const ti = useTranslations("item");
  const link = primaryLink(item);
  const openLink = useOpenLink();
  const openLabel = link && isNamedSite(link.site) ? ti("openSource", { site: ti(`source.${link.site}`) }) : ti("openLink");
  const linkClass =
    "relative z-10 grid size-7 place-items-center rounded-pill text-muted opacity-0 transition-opacity group-hover:opacity-100 group-has-[.cfpp-card-open:focus-visible]:opacity-100 hover:bg-paper hover:text-ink focus-visible:opacity-100 focus-visible:shadow-(--focus-ring) focus-visible:outline-none";

  return (
    <article
      data-ref-kind={item.kind}
      data-ref-id={item.id}
      data-title={item.title}
      data-minutes={suggestedMinutes}
      data-color={item.course?.colorIndex ?? ""}
      aria-current={selected || undefined}
      onKeyDown={(e) => {
        if (e.key === "Enter" && e.shiftKey) {
          e.preventDefault();
          openSchedule(ref);
        } else if (!synced && !ignored && /^[1-5]$/.test(e.key) && !e.metaKey && !e.ctrlKey && !e.altKey) {
          const status = WORK_STATUSES.find((s) => STATUS_SHORTCUT[s] === Number(e.key));
          if (status && status !== item.status) void send({ status });
        }
      }}
      style={courseVars(item.course?.colorIndex)}
      // Ignored cards can't be dragged onto the calendar (they never show there).
      className={`${ignored ? "" : "cfpp-draggable cursor-grab active:cursor-grabbing"} group relative flex min-w-0 gap-2 rounded-tile p-3 ps-4 shadow-sm transition-[box-shadow,transform] duration-(--dur-fast) hover:shadow-md has-[.cfpp-card-open:focus-visible]:shadow-(--focus-ring) ${
        overdue ? "bg-overdue-tint" : "bg-surface"
      } ${done ? "opacity-70" : ""} ${item.removed || ignored ? "opacity-60" : ""} ${selected ? "outline-2 outline-ink" : ""}`}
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
            {item.parts.length > 0 ? (
              <InkTag caseless>{t("parts", { done: item.parts.filter((p) => p.submitted).length, total: item.parts.length })}</InkTag>
            ) : (
              glyph && <InkTag caseless>{t(`source.${item.source as "moodle" | "grpp" | "webwork" | "gradescope"}`)}</InkTag>
            )}
            {item.movedAt && <InkTag tone="accent">{t("moved")}</InkTag>}
            {item.removed && <InkTag>{t("removed")}</InkTag>}
          </span>
        </div>
        {/* The title button covers the whole card (::after), so the card itself is not a nested interactive control. */}
        <button
          type="button"
          onClick={() => openPeek(ref)}
          aria-label={`${item.title}${courseName ? `, ${courseName}` : ""}${due.text ? `, ${due.text}` : ""}, ${t(`statusLabel.${item.status}`)}`}
          className={`cfpp-card-open mt-0.5 line-clamp-2 block w-full text-start font-semibold outline-none after:absolute after:inset-0 after:content-[''] ${ignored ? "cursor-pointer" : "cursor-grab active:cursor-grabbing"} ${done ? "line-through decoration-1" : ""}`}
          dir="auto"
        >
          <span aria-hidden className="me-1.5 inline-block not-italic no-underline">
            {glyph ?? itemIcon(item.id, item.course?.number)}
          </span>
          {item.title}
        </button>
        {item.parts.length > 1 && <PartsStrip parts={item.parts} noDrag={noDragRef} />}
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
          <StatusMenu
            status={item.status}
            disabled={item.removed}
            synced={synced}
            title={synced ? t("syncedFromWebwork") : undefined}
            onPick={(status) => void send({ status })}
            // Restore: back to the status the progress implies (the server does the same for synced sets).
            onRestore={() => void send({ status: statusForProgress(item.progress, "in_progress") })}
          />
        </div>
        {plannedPct !== null && !done && !ignored && (
          <div className="mt-2 flex items-center gap-2" title={t("planned", { planned: formatMinutes(item.plannedMinutes, locale) })}>
            <div className="h-1 flex-1 overflow-hidden rounded-pill bg-line">
              <div className="h-full rounded-pill bg-(--c-bar)" style={{ inlineSize: `${plannedPct}%` }} />
            </div>
            <span className="text-[0.625rem] text-muted">{t("plannedShort", { pct: plannedPct })}</span>
          </div>
        )}
      </div>
      <div className="flex flex-col items-center justify-between">
        {link ? (
          // Opens the assignment's own page (Moodle, grades.cs, WeBWorK or Gradescope) in a new tab.
          <a
            ref={noDragRef}
            href={link.url}
            target="_blank"
            rel="noopener noreferrer"
            draggable={false}
            onClick={(e) => {
              e.stopPropagation();
              openLink(e, link, item.title);
            }}
            aria-label={openLabel}
            title={openLabel}
            className={linkClass}
          >
            <ExternalLink className="size-4" />
          </a>
        ) : (
          <GripVertical className="size-4 text-subtle opacity-0 transition-opacity group-hover:opacity-100" aria-hidden />
        )}
        {!done && !ignored && !item.removed && (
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

/**
 * The status select: pick any work status without opening the item, or ignore / restore it.
 * Synced WebWork sets get only ignore / restore: their status comes from WebWork.
 */
function StatusMenu({
  status,
  disabled,
  synced,
  title,
  onPick,
  onRestore,
}: {
  status: Status;
  disabled: boolean;
  synced: boolean;
  title?: string;
  onPick: (s: Status) => void;
  onRestore: () => void;
}) {
  const t = useTranslations("card");
  const ts = useTranslations("status");
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const ignored = status === IGNORED;
  useEffect(() => {
    if (!open) return;
    // Capture phase: card controls stop propagation, and another card's click must still close this one.
    const onDown = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("pointerdown", onDown, true);
    return () => document.removeEventListener("pointerdown", onDown, true);
  }, [open]);
  const pick = (fn: () => void) => () => {
    setOpen(false);
    fn();
  };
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
        <ul role="menu" aria-label={t("changeStatus")} className="absolute end-0 top-full z-30 mt-1 grid min-w-44 gap-0.5 rounded-tile border border-line bg-surface p-1 shadow-md">
          {!synced &&
            !ignored &&
            WORK_STATUSES.map((s) => (
              <li key={s} role="none">
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={s === status}
                  onClick={pick(() => s !== status && onPick(s))}
                  className="flex w-full items-center gap-2 rounded-[6px] px-1.5 py-1 hover:bg-paper aria-checked:bg-paper"
                >
                  <StatusPill status={s} />
                  <kbd className="ms-auto font-mono text-[0.625rem] text-subtle">{STATUS_SHORTCUT[s]}</kbd>
                </button>
              </li>
            ))}
          {!synced && !ignored && <li role="separator" className="my-0.5 h-px bg-line" />}
          <li role="none">
            <button
              type="button"
              role="menuitem"
              onClick={pick(ignored ? onRestore : () => onPick(IGNORED))}
              className="flex w-full items-center gap-2 rounded-[6px] px-1.5 py-1 text-start text-meta font-semibold text-muted hover:bg-paper hover:text-ink"
            >
              {ignored ? <Eye aria-hidden className="size-3.5 shrink-0" /> : <EyeOff aria-hidden className="size-3.5 shrink-0" />}
              <span>{ignored ? t("restore") : t("ignore")}</span>
            </button>
          </li>
        </ul>
      )}
    </div>
  );
}
