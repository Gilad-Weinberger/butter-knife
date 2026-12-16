"use client";
import { CalendarPlus, GripVertical } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { CourseDot } from "@/components/ui/CourseDot";
import { courseVars } from "@/components/ui/course-style";
import { InkTag } from "@/components/ui/InkTag";
import { StatusPill } from "@/components/ui/StatusPill";
import { usePatchState } from "@/lib/api-client/queries";
import { describeDue, formatMinutes } from "@/lib/format";
import { useUi } from "@/lib/stores/ui";
import type { Item } from "@/shared/contracts/planning";
import { STATUSES, STATUS_SHORTCUT } from "@/shared/domain/status";

/**
 * A sidebar card (PRD §6.2). Draggable onto the calendar (FullCalendar reads the
 * data-* attributes). Keyboard: Enter opens, Shift+Enter schedules, 1–5 set status.
 */
export function AssignmentCard({ item, suggestedMinutes = 90 }: { item: Item; suggestedMinutes?: number }) {
  const t = useTranslations("card");
  const locale = useLocale();
  const openPeek = useUi((s) => s.openPeek);
  const openSchedule = useUi((s) => s.openSchedule);
  const patch = usePatchState(item.kind, item.id);
  const due = describeDue(item.dueAt, locale);
  const overdue = due.tone === "overdue" && item.status !== "submitted";
  const done = item.status === "submitted";
  const ref = { kind: item.kind, id: item.id };
  const courseName = item.course ? (locale === "en" && item.course.nameEn ? item.course.nameEn : item.course.nameHe) : null;
  const estimateMin = item.estimateHours ? item.estimateHours * 60 : null;
  const plannedPct = estimateMin ? Math.min(100, Math.round((item.plannedMinutes / estimateMin) * 100)) : null;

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
        } else if (/^[1-5]$/.test(e.key) && !e.metaKey && !e.ctrlKey && !e.altKey) {
          const status = STATUSES.find((s) => STATUS_SHORTCUT[s] === Number(e.key));
          if (status) patch.mutate({ patch: { status }, version: item.version });
        }
      }}
      style={courseVars(item.course?.colorIndex)}
      className={`cfpp-draggable group relative flex cursor-grab gap-2 overflow-hidden rounded-tile p-3 ps-4 shadow-sm transition-[box-shadow,transform] duration-(--dur-fast) hover:shadow-md has-[.cfpp-card-open:focus-visible]:shadow-(--focus-ring) active:cursor-grabbing ${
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
            {item.isNew && !item.movedAt && <InkTag>{t("new")}</InkTag>}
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
          {item.title}
        </button>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-meta">
          {due.text && (
            <time dateTime={item.dueAt ?? undefined} className={overdue ? "font-bold text-overdue-ink" : due.tone === "soon" ? "font-semibold text-ink" : "text-muted"}>
              {overdue ? t("overdue", { when: due.text }) : due.text}
            </time>
          )}
          <StatusPill status={item.status} compact={item.status === "not_started"} />
          {item.progress > 0 && item.status !== "submitted" && <span className="font-mono text-muted">{item.progress}%</span>}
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
