"use client";
import "@fullcalendar/react/skeleton.css";
import "@fullcalendar/react/themes/classic/theme.css";
import FullCalendar, { type CalendarRef, type DatesSetInfo, type EventDragStopInfo, type EventDropInfo, type EventInput, type EventResizeDoneInfo } from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/react/daygrid";
import interactionPlugin, { Draggable } from "@fullcalendar/react/interaction";
import listPlugin from "@fullcalendar/react/list";
import heLocale from "@fullcalendar/react/locales/he";
import classicThemePlugin from "@fullcalendar/react/themes/classic";
import timeGridPlugin from "@fullcalendar/react/timegrid";
import { ChevronLeft, ChevronRight, MapPin, UserRound } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { courseVars } from "@/components/ui/course-style";
import { createBlock, deleteBlock, patchBlock, useCalendar, useItems } from "@/lib/api-client/queries";
import { formatTime } from "@/lib/format";
import { useGuest } from "@/lib/guest";
import { announce, toastError } from "@/lib/stores/toast";
import { useUi, type CalendarViewId } from "@/lib/stores/ui";
import type { CalendarItem } from "@/shared/contracts/planning";
import { itemIcon, sourceIcon } from "@/shared/domain/item-icon";
import { EventCard, type EventCardState } from "./EventCard";
import { isOver, pointOf } from "./place-card";
import { TrashDrop } from "./TrashDrop";
import { blockIdOf, useBlockEdits } from "./use-block-edits";

const FC_VIEW: Record<CalendarViewId, string> = { day: "timeGridDay", week: "timeGridWeek", month: "dayGridMonth", agenda: "listWeek" };
const VIEWS: CalendarViewId[] = ["day", "week", "month", "agenda"];
type Pending = { tempId: string; refKind: "assignment" | "task"; refId: string; title: string; start: string; end: string; colorIndex: number | null };

/** The local date of an instant, for the all-day lane. */
function localDay(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** An exam with hours also gets a chip in the all-day lane, so it's seen without scrolling to its hour. */
function examChip(i: CalendarItem): EventInput {
  return { id: `${i.id}:day`, title: i.title, start: localDay(i.start), allDay: true, editable: false, extendedProps: { item: i } };
}

function toEvent(i: CalendarItem): EventInput {
  if (i.layer === "deadline") {
    // Deadlines live in the all-day lane, on their local date, with the time in the label.
    return { id: i.id, title: i.title, start: localDay(i.start), allDay: true, editable: false, extendedProps: { item: i } };
  }
  return {
    id: i.id,
    title: i.title,
    start: i.start,
    end: i.end,
    allDay: i.allDay,
    editable: i.layer === "block",
    durationEditable: i.layer === "block",
    extendedProps: { item: i },
  };
}

export function CalendarView() {
  const t = useTranslations("calendar");
  const locale = useLocale();
  const { refresh, editCache, change, remove, deleteWithUndo } = useBlockEdits();
  const ref = useRef<CalendarRef>(null);
  const { view, setView, showWeekend, toggleWeekend, openPeek } = useUi();
  const guest = useGuest(); // public home page: an empty, read-only calendar
  const [range, setRange] = useState<{ from: string; to: string } | null>(null);
  const [title, setTitle] = useState("");
  const [pending, setPending] = useState<Pending[]>([]);
  const [card, setCard] = useState<EventCardState | null>(null);
  const closeCard = useCallback(() => setCard(null), []);
  const [draggingBlock, setDraggingBlock] = useState(false);
  const bin = useRef<HTMLDivElement>(null);
  const droppedOnBin = useRef(false);
  const cal = useCalendar(range?.from ?? null, range?.to ?? null);
  const items = cal.data?.items ?? [];
  // Deadline chips show the item's icon; the course number for it comes from the sidebar's items.
  const sidebarItems = useItems();
  const icons = new Map((sidebarItems.data?.items ?? []).map((i) => [i.id, sourceIcon(i.source) ?? itemIcon(i.id, i.course?.number)]));

  // Friday/Saturday stay hidden unless asked for, or unless something is scheduled there (PRD §6.5).
  const weekendBusy = items.some((i) => {
    const day = new Date(i.start).getDay();
    return (day === 5 || day === 6) && i.layer !== "lesson";
  });
  const hiddenDays = showWeekend || weekendBusy || view === "month" ? [] : [5, 6];

  const events: EventInput[] = [
    ...items.map(toEvent),
    // Only where there is an hour grid: month and agenda would just list the exam twice.
    ...(view === "day" || view === "week" ? items.filter((i) => i.layer === "exam" && !i.allDay).map(examChip) : []),
    ...pending.map((p) => ({
      id: p.tempId,
      title: p.title,
      start: p.start,
      end: p.end,
      editable: false,
      extendedProps: {
        item: { id: p.tempId, layer: "block", title: p.title, start: p.start, end: p.end, allDay: false, colorIndex: p.colorIndex, courseId: null, refKind: p.refKind, refId: p.refId, location: null, status: null, done: false, afterDeadline: false, label: null, staff: null, parts: [] } satisfies CalendarItem,
        pending: true,
      },
    })),
  ];

  // External drag from sidebar cards. FullCalendar v7's `drop` reports `draggedEl`
  // as undefined for delegated Draggables, so the grabbed card is tracked here.
  const dragEl = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const target = e.target as Element | null;
      dragEl.current = target?.closest("[data-no-drag]") ? null : (target?.closest<HTMLElement>(".cfpp-draggable") ?? null);
    };
    document.addEventListener("pointerdown", onDown, true);
    const draggable = new Draggable(document.body, {
      itemSelector: ".cfpp-draggable",
      minDistance: 6,
      eventData: (el) => ({
        title: el.dataset.title ?? "",
        duration: { minutes: Number(el.dataset.minutes ?? 90) },
        create: false,
        extendedProps: { mirrorColor: el.dataset.color ? Number(el.dataset.color) : null },
      }),
    });
    return () => {
      document.removeEventListener("pointerdown", onDown, true);
      draggable.destroy();
    };
  }, []);

  useEffect(() => {
    ref.current?.getApi().changeView(FC_VIEW[view]);
  }, [view]);

  // FullCalendar's scroll area can't be focused, and has no option for it: without this, the hours
  // out of view can't be reached by keyboard.
  const gridRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;
    const watched = new WeakSet<Element>();
    const mark = () => {
      for (const el of grid.querySelectorAll<HTMLElement>("div")) {
        if (!/auto|scroll/.test(getComputedStyle(el).overflowY)) continue;
        // The library settles its layout after rendering: look again whenever the content changes size.
        for (const child of [el, ...el.children]) {
          if (watched.has(child)) continue;
          watched.add(child);
          resized.observe(child);
        }
        const scrolls = el.scrollHeight > el.clientHeight;
        const marked = el.dataset.scrollArea !== undefined;
        if (scrolls === marked) continue;
        // A table may only hold rows and row groups, so a focusable scroll area takes over the role of
        // the row group right around it (day, week) or inside it (month).
        const group = marked
          ? grid.querySelector("[data-was-rowgroup]")
          : el.parentElement?.getAttribute("role") === "rowgroup"
            ? el.parentElement
            : el.querySelector("[role=rowgroup]");
        if (scrolls) {
          el.tabIndex = 0;
          el.dataset.scrollArea = "";
          if (group) {
            el.setAttribute("role", "rowgroup");
            group.setAttribute("role", "presentation");
            group.setAttribute("data-was-rowgroup", "");
          }
        } else {
          el.removeAttribute("tabindex");
          delete el.dataset.scrollArea;
          if (group) {
            el.removeAttribute("role");
            group.setAttribute("role", "rowgroup");
            group.removeAttribute("data-was-rowgroup");
          }
        }
      }
    };
    // Observing also reports once right away, after layout.
    const resized = new ResizeObserver(mark);
    resized.observe(grid);
    // A new view replaces the scroll area.
    const replaced = new MutationObserver(mark);
    replaced.observe(grid, { childList: true, subtree: true });
    return () => {
      resized.disconnect();
      replaced.disconnect();
    };
  }, []);

  // T = today; ←/→ = previous/next period, mirrored in RTL (PRD §5.5).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || el?.closest("input, textarea, select, [contenteditable=true], [role=dialog]")) return;
      const cal = ref.current?.getApi();
      if (!cal) return;
      if (e.key === "t" || e.key === "T") return cal.today();
      // Arrows only when focus isn't inside a list or widget that uses them.
      if (el && el !== document.body && !el.closest("#calendar")) return;
      const rtl = document.documentElement.dir === "rtl";
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      if (e.key === "ArrowLeft" === rtl) cal.next();
      else cal.prev();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const scheduleBlock = async (p: Omit<Pending, "tempId">) => {
    const tempId = `tmp:${crypto.randomUUID()}`;
    setPending((xs) => [...xs, { ...p, tempId }]);
    try {
      const block = await createBlock({ [p.refKind === "assignment" ? "assignmentId" : "taskId"]: p.refId, startsAt: p.start, endsAt: p.end });
      const id = `blk:${block.id}`;
      editCache((xs) => [
        ...xs.filter((i) => i.id !== id),
        { id, layer: "block", title: p.title, start: block.startsAt, end: block.endsAt, allDay: false, colorIndex: p.colorIndex, courseId: null, refKind: p.refKind, refId: p.refId, location: null, status: null, done: false, afterDeadline: false, label: null, staff: null, parts: [] },
      ]);
      announce(t("scheduled", { when: `${formatTime(block.startsAt, locale)}` }), async () => {
        remove(id);
        await deleteBlock(block.id).catch(() => toastError(t("undoFailed")));
        refresh();
      });
      refresh();
    } catch {
      toastError(t("scheduleFailed"));
    } finally {
      setPending((xs) => xs.filter((x) => x.tempId !== tempId));
    }
  };

  // The library reports the end of a drag before the drop itself, and no drop at all when the block
  // lands where it started. So the stop decides, the drop only steps aside, and the delete runs after both.
  const onDragStop = (info: EventDragStopInfo) => {
    const item = info.event.extendedProps.item as CalendarItem;
    const p = pointOf(info.jsEvent);
    droppedOnBin.current = Boolean(item.layer === "block" && p && bin.current && isOver(bin.current.getBoundingClientRect(), p.x, p.y));
    setDraggingBlock(false);
    if (!droppedOnBin.current) return;
    setTimeout(() => {
      droppedOnBin.current = false;
      void deleteWithUndo(item);
    });
  };

  const onChange = (info: EventDropInfo | EventResizeDoneInfo) => {
    if (droppedOnBin.current) return info.revert();
    const item = info.event.extendedProps.item as CalendarItem;
    if (item.layer !== "block" || !info.event.start || !info.event.end) return info.revert();
    const blockId = blockIdOf(item);
    const old = { startsAt: item.start, endsAt: item.end };
    const next = { startsAt: info.event.start.toISOString(), endsAt: info.event.end.toISOString() };
    change(item.id, { start: next.startsAt, end: next.endsAt });
    patchBlock(blockId, next).then(
      () => {
        announce(t("moved"), async () => {
          change(item.id, { start: old.startsAt, end: old.endsAt });
          await patchBlock(blockId, old).catch(() => toastError(t("undoFailed")));
          refresh();
        });
        refresh();
      },
      () => {
        change(item.id, { start: old.startsAt, end: old.endsAt });
        toastError(t("moveFailed"));
      },
    );
  };

  const api = () => ref.current?.getApi();

  return (
    <section id="calendar" tabIndex={-1} aria-label={t("label")} className="cfpp-cal relative flex min-h-0 flex-1 flex-col rounded-card bg-surface p-3 shadow-sm outline-none">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => api()?.today()} className="h-9 rounded-pill bg-paper px-4 text-meta font-semibold hover:bg-line">
          {t("today")}
        </button>
        <div className="flex">
          <button type="button" onClick={() => api()?.prev()} aria-label={t("prev")} className="grid size-9 place-items-center rounded-pill hover:bg-paper">
            <ChevronLeft className="rtl-flip size-4" />
          </button>
          <button type="button" onClick={() => api()?.next()} aria-label={t("next")} className="grid size-9 place-items-center rounded-pill hover:bg-paper">
            <ChevronRight className="rtl-flip size-4" />
          </button>
        </div>
        <h2 className="font-display text-title font-black" aria-live="polite">
          {title}
        </h2>
        {cal.isFetching && <span className="text-meta text-muted">{t("syncing")}</span>}
        <div className="ms-auto flex items-center gap-1 rounded-pill bg-paper p-1" role="group" aria-label={t("views")}>
          {VIEWS.map((v) => (
            <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)} className="rounded-pill px-3 py-1 text-meta font-semibold text-muted aria-pressed:bg-ink aria-pressed:text-bg">
              {t(`view.${v}`)}
            </button>
          ))}
        </div>
        {view !== "month" && (
          <button type="button" aria-pressed={showWeekend} onClick={toggleWeekend} className="rounded-pill bg-paper px-3 py-1.5 text-meta font-semibold text-muted aria-pressed:bg-ink aria-pressed:text-bg">
            {t("weekend")}
          </button>
        )}
      </div>

      {cal.isError && (
        <p role="alert" className="mb-2 rounded-tile bg-overdue-tint p-2 text-meta text-overdue-ink">
          {t("loadError")}
        </p>
      )}

      <div ref={gridRef} className="min-h-0 flex-1 [&_[data-scroll-area]:focus-visible]:outline-2 [&_[data-scroll-area]:focus-visible]:-outline-offset-2 [&_[data-scroll-area]:focus-visible]:outline-accent">
        <FullCalendar
          ref={ref}
          plugins={[classicThemePlugin, timeGridPlugin, dayGridPlugin, listPlugin, interactionPlugin]}
          initialView={FC_VIEW[view]}
          headerToolbar={false}
          locale={locale === "he" ? heLocale : "en-gb"}
          direction={locale === "he" ? "rtl" : "ltr"}
          firstDay={0}
          height="100%"
          hiddenDays={hiddenDays}
          nowIndicator
          allDayText={t("allDay")}
          slotMinTime="07:00:00"
          slotMaxTime="24:00:00"
          scrollTime="08:00:00"
          slotDuration="00:30:00"
          snapDuration="00:15:00"
          eventTimeFormat={{ hour: "2-digit", minute: "2-digit", hour12: false }}
          slotHeaderFormat={{ hour: "2-digit", minute: "2-digit", hour12: false }}
          dayHeaderFormat={{ weekday: "short", day: "numeric" }}
          droppable={!guest}
          editable={!guest}
          eventOverlap
          eventResizableFromStart
          longPressDelay={350}
          events={events}
          datesSet={(info: DatesSetInfo) => {
            setCard(null);
            setRange({ from: info.start.toISOString(), to: info.end.toISOString() });
            setTitle(info.view.title);
          }}
          drop={(info) => {
            const el = (info.draggedEl as HTMLElement | undefined) ?? dragEl.current;
            if (!el) return;
            const refKind = el.dataset.refKind as "assignment" | "task" | undefined;
            const refId = el.dataset.refId;
            if (!refKind || !refId) return;
            const minutes = Number(el.dataset.minutes ?? 90);
            const start = info.allDay ? new Date(info.date.getFullYear(), info.date.getMonth(), info.date.getDate(), 18, 0) : info.date;
            const end = new Date(start.getTime() + minutes * 60_000);
            void scheduleBlock({ refKind, refId, title: el.dataset.title ?? "", start: start.toISOString(), end: end.toISOString(), colorIndex: el.dataset.color ? Number(el.dataset.color) : null });
          }}
          eventDragStart={(info) => {
            droppedOnBin.current = false;
            setDraggingBlock((info.event.extendedProps.item as CalendarItem | undefined)?.layer === "block");
          }}
          eventDragStop={onDragStop}
          eventDrop={onChange}
          eventResize={onChange}
          eventClick={(info) => {
            info.jsEvent.preventDefault();
            const item = info.event.extendedProps.item as CalendarItem;
            if (item.id.startsWith("tmp:")) return;
            if (item.layer === "block" || (item.layer === "deadline" && item.refId)) {
              setCard({ item, el: info.el });
            } else if (item.refKind && item.refId) {
              openPeek({ kind: item.refKind, id: item.refId });
            }
          }}
          eventClass="cfpp-fc-ev"
          eventInnerClass="cfpp-fc-ev-inner"
          allDayHeaderClass="cfpp-allday-header"
          dayLaneClass={(info) => (info.isToday ? "cfpp-today" : "")}
          dayHeaderClass={(info) => (info.isToday ? "cfpp-today-header" : "")}
          eventContent={(arg) => {
            const item = arg.event.extendedProps.item as CalendarItem | undefined;
            // The drag preview of a sidebar card has no item yet.
            if (!item) return <DragPreview title={arg.event.title} colorIndex={(arg.event.extendedProps.mirrorColor as number | null | undefined) ?? null} />;
            return <EventBody item={item} pending={Boolean(arg.event.extendedProps.pending)} inAllDay={arg.event.allDay} locale={locale} icon={item.refId ? (icons.get(item.refId) ?? null) : null} />;
          }}
        />
      </div>
      {draggingBlock && <TrashDrop ref={bin} />}
      {card && <EventCard key={card.item.id} state={card} onClose={closeCard} />}
    </section>
  );
}

function DragPreview({ title, colorIndex }: { title: string; colorIndex: number | null }) {
  return (
    <div style={courseVars(colorIndex)} className="cfpp-ev flex h-full flex-col overflow-hidden rounded-[10px] border-s-4 border-(--c-bar) bg-surface px-2 py-1 text-meta opacity-90 shadow-lg">
      <span className="truncate font-semibold" dir="auto">
        ⏱ {title}
      </span>
    </div>
  );
}

function EventBody({ item, pending, inAllDay, locale, icon }: { item: CalendarItem; pending: boolean; inAllDay: boolean; locale: string; icon: string | null }) {
  const t = useTranslations("calendar");
  const style = courseVars(item.colorIndex);
  if (item.layer === "deadline") {
    return (
      <div style={style} className={`cfpp-ev cfpp-ev-deadline course-tint relative flex w-full min-w-0 items-center gap-1 overflow-hidden rounded-[8px] px-1.5 pt-0.5 text-meta ${item.parts.length > 1 ? "pb-2" : "pb-0.5"} ${item.done ? "course-tint-soft line-through" : ""}`}>
        {icon ? (
          <span aria-hidden className={`shrink-0 leading-none ${item.done ? "opacity-60" : ""}`}>
            {icon}
          </span>
        ) : (
          <span aria-hidden className="size-1.5 shrink-0 rounded-pill bg-(--c-bar)" />
        )}
        <span className="font-mono">{formatTime(item.start, locale)}</span>
        <span className="truncate font-semibold" dir="auto">
          {item.title}
        </span>
        {item.parts.length > 1 && (
          // Several Gradescope questions, one tag: a segment each, filled once submitted.
          <>
            <span className="sr-only">{t("partsSubmitted", { done: item.parts.filter(Boolean).length, total: item.parts.length })}</span>
            <span aria-hidden className="absolute inset-x-1.5 bottom-1 flex h-[3px] gap-0.5">
              {item.parts.map((submitted, i) => (
                <span key={i} className={`flex-1 rounded-pill bg-(--c-bar) ${submitted ? "" : "opacity-30"}`} />
              ))}
            </span>
          </>
        )}
      </div>
    );
  }
  if (item.layer === "block") {
    return (
      <div
        style={style}
        className={`cfpp-ev cfpp-ev-block flex h-full flex-col overflow-hidden rounded-[10px] border-s-4 border-(--c-bar) bg-surface px-2 py-1 text-meta ${pending ? "animate-pulse" : ""} ${item.done ? "text-muted" : "shadow-sm"} ${item.afterDeadline ? "cfpp-after-deadline" : ""}`}
        title={item.afterDeadline ? t("afterDeadline") : undefined}
      >
        <span className="truncate font-semibold" dir="auto">
          {item.done ? "✓ " : "⏱ "}
          {item.title}
        </span>
        <span className="truncate text-muted">
          <bdi dir="ltr">{formatTime(item.start, locale)}–{formatTime(item.end, locale)}</bdi>
          {item.label ? ` · ${item.label}` : ""}
        </span>
      </div>
    );
  }
  // Lessons, exams, other events: tinted, not draggable.
  return (
    <div
      style={style}
      title={[item.title, item.location, item.staff].filter(Boolean).join("\n")}
      className={`cfpp-ev course-tint flex h-full flex-col overflow-hidden rounded-[10px] px-2 py-1 text-meta ${item.layer === "exam" ? "cfpp-ev-exam" : "course-tint-soft"}`}
    >
      <span className="truncate font-semibold" dir="auto">
        {item.layer === "exam" ? "📝 " : ""}
        {inAllDay && !item.allDay && <span className="font-mono">{formatTime(item.start, locale)} </span>}
        {item.title}
      </span>
      {item.location && !(inAllDay && !item.allDay) && (
        <span className="flex min-w-0 items-center gap-1 opacity-90">
          <MapPin aria-hidden className="size-3 shrink-0" />
          <span className="truncate" dir="auto">
            {item.location}
          </span>
        </span>
      )}
      {/* Hour-long (or shorter) lessons have no room for the staff line: it stays in the tooltip. */}
      {item.staff && !inAllDay && new Date(item.end).getTime() - new Date(item.start).getTime() > 60 * 60_000 && (
        <span className="flex min-w-0 items-center gap-1 opacity-90">
          <UserRound aria-hidden className="size-3 shrink-0" />
          <span className="truncate" dir="auto">
            {item.staff}
          </span>
        </span>
      )}
    </div>
  );
}
