"use client";
import { Check, ExternalLink, Trash2, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { createBlock, deleteBlock, patchBlock } from "@/lib/api-client/queries";
import { formatDate, formatTime } from "@/lib/format";
import { toast, toastError } from "@/lib/stores/toast";
import { useUi } from "@/lib/stores/ui";
import type { CalendarItem } from "@/shared/contracts/planning";

export interface BlockPopoverState {
  item: CalendarItem;
  x: number;
  y: number;
}

/** Note, mark done, delete (with undo) and open, for one work block. */
export function BlockPopover({ state, onClose, onChanged }: { state: BlockPopoverState; onClose: () => void; onChanged: () => void }) {
  const t = useTranslations("calendar");
  const locale = useLocale();
  const openPeek = useUi((s) => s.openPeek);
  const { item } = state;
  const id = item.id.replace(/^blk:/, "");
  const [note, setNote] = useState(item.label ?? "");
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    box.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    const onDown = (e: MouseEvent) => !box.current?.contains(e.target as Node) && onClose();
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onDown);
    };
  }, [onClose]);

  const run = async (fn: () => Promise<unknown>, fail: string) => {
    try {
      await fn();
      onChanged();
    } catch {
      toastError(fail);
    }
  };

  const left = Math.min(Math.max(12, state.x - 150), window.innerWidth - 312);
  const top = Math.min(state.y + 8, window.innerHeight - 240);

  return (
    <div
      ref={box}
      role="dialog"
      aria-label={item.title}
      tabIndex={-1}
      style={{ left, top }}
      className="fixed z-40 w-[300px] rounded-tile bg-surface p-4 shadow-lg outline-none"
    >
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="font-semibold" dir="auto">
            {item.title}
          </p>
          <p className="text-meta text-muted">
            {formatDate(item.start, locale)} · <bdi dir="ltr">{formatTime(item.start, locale)}–{formatTime(item.end, locale)}</bdi>
          </p>
          {item.afterDeadline && <p className="mt-1 text-meta font-semibold text-overdue-ink">{t("afterDeadline")}</p>}
        </div>
        <button type="button" onClick={onClose} aria-label={t("close")} className="text-muted hover:text-ink">
          <X className="size-4" />
        </button>
      </div>
      <label className="mt-3 block text-meta text-muted">
        {t("note")}
        <input
          value={note}
          maxLength={500}
          dir="auto"
          onChange={(e) => setNote(e.target.value)}
          onBlur={() => note !== (item.label ?? "") && run(() => patchBlock(id, { note: note || null }), t("saveFailed"))}
          className="mt-1 h-9 w-full rounded-input bg-paper px-3 text-body text-ink outline-none focus:shadow-(--focus-ring)"
        />
      </label>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => run(() => patchBlock(id, { done: !item.done }), t("saveFailed")).then(onClose)}
          className="flex h-9 items-center gap-1.5 rounded-pill bg-paper px-3 text-meta font-semibold hover:bg-line"
        >
          <Check className="size-4" aria-hidden /> {item.done ? t("markNotDone") : t("markDone")}
        </button>
        {item.refKind && item.refId && (
          <button
            type="button"
            onClick={() => {
              openPeek({ kind: item.refKind!, id: item.refId! });
              onClose();
            }}
            className="flex h-9 items-center gap-1.5 rounded-pill bg-paper px-3 text-meta font-semibold hover:bg-line"
          >
            <ExternalLink className="size-4" aria-hidden /> {t("open")}
          </button>
        )}
        <button
          type="button"
          onClick={() =>
            run(async () => {
              await deleteBlock(id);
              toast(t("deleted"), async () => {
                if (!item.refKind || !item.refId) return;
                await createBlock({ [item.refKind === "assignment" ? "assignmentId" : "taskId"]: item.refId, startsAt: item.start, endsAt: item.end, note: item.label }).catch(() => toastError(t("undoFailed")));
                onChanged();
              });
            }, t("saveFailed")).then(onClose)
          }
          className="ms-auto flex h-9 items-center gap-1.5 rounded-pill px-3 text-meta font-semibold text-overdue-ink hover:bg-overdue-tint"
        >
          <Trash2 className="size-4" aria-hidden /> {t("delete")}
        </button>
      </div>
    </div>
  );
}
