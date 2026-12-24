"use client";
import { BookOpen, Check, Clock, ExternalLink, NotebookPen, Trash2, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { openLabel } from "@/components/item/ItemView";
import { useOpenLink } from "@/components/item/use-open-link";
import { Button } from "@/components/ui/Button";
import { StatusPill } from "@/components/ui/StatusPill";
import { courseVars } from "@/components/ui/course-style";
import { useCanSubmit } from "@/lib/api-client/moodle-queries";
import { patchBlock, useItems } from "@/lib/api-client/queries";
import { describeDue, formatDate, formatTime } from "@/lib/format";
import { toastError } from "@/lib/stores/toast";
import { useUi } from "@/lib/stores/ui";
import type { CalendarItem } from "@/shared/contracts/planning";
import { primaryLink } from "@/shared/domain/item-link";
import { isOpen } from "@/shared/domain/status";
import { placeCard } from "./place-card";
import { blockIdOf, useBlockEdits } from "./use-block-edits";

export interface EventCardState {
  item: CalendarItem;
  el: HTMLElement;
}

const PHONE = 640;
const iconBtn = "grid size-9 place-items-center rounded-pill text-muted hover:bg-paper hover:text-ink focus-visible:shadow-(--focus-ring) focus-visible:outline-none";

/** The small card beside a deadline or a planned block, like Google Calendar's. A bottom sheet on phones. */
export function EventCard({ state, onClose }: { state: EventCardState; onClose: () => void }) {
  const t = useTranslations("calendar");
  const ti = useTranslations("item");
  const tc = useTranslations("card");
  const locale = useLocale();
  const openPeek = useUi((s) => s.openPeek);
  const openLink = useOpenLink();
  const edits = useBlockEdits();
  const { item, el } = state;
  const block = item.layer === "block";
  // Course, status and link are already loaded for the sidebar. An item missing there just has fewer rows.
  const info = useItems().data?.items.find((i) => i.id === item.refId) ?? null;
  const canSubmit = useCanSubmit(info);
  const link = info ? primaryLink(info) : null;
  const due = describeDue(item.start, locale);
  const course = info?.course ? (locale === "en" && info.course.nameEn ? info.course.nameEn : info.course.nameHe) : null;

  const [note, setNote] = useState(item.label ?? "");
  const typed = useRef(item.label ?? "");
  const saved = useRef(item.label ?? "");
  const box = useRef<HTMLDivElement>(null);

  const saveNote = () => {
    const next = typed.current.trim();
    if (!block || next === saved.current) return;
    const before = saved.current;
    saved.current = next;
    edits.change(item.id, { label: next || null });
    patchBlock(blockIdOf(item), { note: next || null }).then(edits.refresh, () => {
      edits.change(item.id, { label: before || null });
      toastError(t("saveFailed"));
    });
  };
  // However the card closes (Esc, a press outside, another view), an unsaved note is saved.
  const onLeave = useRef(saveNote);
  useEffect(() => {
    onLeave.current = saveNote;
  });
  useEffect(() => () => onLeave.current(), []);

  // Beside the event, by the card's real size. Again when it grows (its rows load a moment later).
  useLayoutEffect(() => {
    const card = box.current;
    if (!card) return;
    const place = () => {
      if (window.innerWidth < PHONE) return;
      const { left, top } = placeCard(el.getBoundingClientRect(), { width: card.offsetWidth, height: card.offsetHeight }, { width: window.innerWidth, height: window.innerHeight });
      card.style.left = `${left}px`;
      card.style.top = `${top}px`;
    };
    if (el.isConnected) place();
    const grown = new ResizeObserver(() => el.isConnected && place());
    grown.observe(card);
    return () => grown.disconnect();
  }, [el]);

  useEffect(() => {
    box.current?.focus({ preventScroll: true });
    const width = window.innerWidth;
    const outside = (e: Event) => !box.current?.contains(e.target as Node);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    const onDown = (e: Event) => outside(e) && onClose();
    // A phone's keyboard changes the height and scrolls the page: that must not close the sheet.
    const onResize = () => window.innerWidth !== width && onClose();
    const onScroll = (e: Event) => window.innerWidth >= PHONE && outside(e) && onClose();
    window.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown, true);
    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onScroll, true);
      if (el.isConnected) el.focus({ preventScroll: true });
    };
  }, [onClose, el]);

  const toggleDone = async () => {
    const done = !item.done;
    edits.change(item.id, { done });
    onClose();
    try {
      await patchBlock(blockIdOf(item), { done });
    } catch {
      edits.change(item.id, { done: !done });
      toastError(t("saveFailed"));
    }
    edits.refresh();
  };

  return (
    <div
      ref={box}
      role="dialog"
      aria-label={item.title}
      tabIndex={-1}
      style={courseVars(item.colorIndex)}
      className="card-in fixed z-40 w-[340px] rounded-card bg-surface p-4 pt-2 shadow-lg outline-none max-sm:inset-x-0 max-sm:bottom-0 max-sm:w-auto max-sm:rounded-b-none max-sm:pb-6"
    >
      <div className="-me-2 flex justify-end">
        {link && info && (
          <a href={link.url} onClick={(e) => openLink(e, link, info.title)} target="_blank" rel="noopener noreferrer" className={iconBtn} aria-label={openLabel(ti, info)} title={openLabel(ti, info)}>
            <ExternalLink aria-hidden className="size-4" />
          </a>
        )}
        {block && (
          <button
            type="button"
            onClick={() => {
              const label = typed.current.trim() || null;
              saved.current = typed.current.trim(); // deleted: nothing left to save
              onClose();
              void edits.deleteWithUndo({ ...item, label });
            }}
            className={iconBtn}
            aria-label={t("delete")}
            title={t("delete")}
          >
            <Trash2 aria-hidden className="size-4" />
          </button>
        )}
        <button type="button" onClick={onClose} className={iconBtn} aria-label={t("close")} title={`${t("close")} (Esc)`}>
          <X aria-hidden className="size-4" />
        </button>
      </div>

      <div className="grid grid-cols-[1.25rem_1fr] items-start gap-x-3 gap-y-3">
        <span aria-hidden className="mt-1.5 size-3.5 justify-self-center rounded-[4px] bg-(--c-bar)" />
        <div className="min-w-0">
          <p className={`line-clamp-3 text-title leading-snug font-bold break-words ${item.done ? "line-through opacity-70" : ""}`}>
            {/* Its own direction, but always starting at the card's side. */}
            <bdi>{item.title}</bdi>
          </p>
          {block && item.afterDeadline && <p className="mt-1 text-meta font-semibold text-overdue-ink">{t("afterDeadline")}</p>}
        </div>

        <Clock aria-hidden className="mt-0.5 size-4 justify-self-center text-muted" />
        <p>
          {formatDate(item.start, locale)} ·{" "}
          {block ? (
            <bdi dir="ltr">
              {formatTime(item.start, locale)}–{formatTime(item.end, locale)}
            </bdi>
          ) : (
            <>
              {formatTime(item.start, locale)}{" "}
              {info && isOpen(info.status) && <span className={`text-meta ${due.tone === "overdue" ? "font-bold text-overdue-ink" : "text-muted"}`}>({due.tone === "overdue" ? tc("overdue", { when: due.text }) : due.text})</span>}
            </>
          )}
        </p>

        {course && (
          <>
            <BookOpen aria-hidden className="mt-0.5 size-4 justify-self-center text-muted" />
            <p className="min-w-0 truncate">
              <bdi>{course}</bdi>
            </p>
          </>
        )}

        {info && (
          <>
            <Check aria-hidden className="mt-1 size-4 justify-self-center text-muted" />
            <div>
              <StatusPill status={info.status} />
            </div>
          </>
        )}

        {block && (
          <>
            <NotebookPen aria-hidden className="mt-2.5 size-4 justify-self-center text-muted" />
            <input
              value={note}
              maxLength={500}
              dir="auto"
              aria-label={t("note")}
              placeholder={t("note")}
              onChange={(e) => {
                typed.current = e.target.value;
                setNote(e.target.value);
              }}
              onBlur={saveNote}
              className="h-9 w-full min-w-0 rounded-input bg-paper px-3 text-body outline-none focus:shadow-(--focus-ring)"
            />
          </>
        )}
      </div>

      <div className="mt-4 flex flex-wrap justify-end gap-2">
        {block && (
          <Button variant="secondary" className="h-9 px-4 text-meta" onClick={() => void toggleDone()}>
            <Check className="size-4" aria-hidden /> {item.done ? t("markNotDone") : t("markDone")}
          </Button>
        )}
        {item.refKind && item.refId && (
          <Button
            className="h-9 px-4 text-meta"
            onClick={() => {
              onClose();
              openPeek({ kind: item.refKind!, id: item.refId! });
            }}
          >
            {t("open")}
          </Button>
        )}
        {canSubmit && item.refKind && item.refId && (
          <Button
            variant="secondary"
            className="h-9 px-4 text-meta"
            onClick={() => {
              onClose();
              openPeek({ kind: item.refKind!, id: item.refId!, focus: "submit" });
            }}
          >
            {t("submit")}
          </Button>
        )}
      </div>
    </div>
  );
}
