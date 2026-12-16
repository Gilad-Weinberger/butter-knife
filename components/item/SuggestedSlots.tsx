"use client";
import { CalendarPlus } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useQueryClient } from "@tanstack/react-query";
import { createBlock, deleteBlock, invalidatePlanning, qk, useSuggestedSlots, type ItemKind } from "@/lib/api-client/queries";
import { formatDate, formatMinutes, formatTime } from "@/lib/format";
import { announce, toastError } from "@/lib/stores/toast";

/** The 3 nearest free slots before the deadline; one click schedules a work block (PRD §5.3 Flow B). */
export function SuggestedSlots({ kind, id, onScheduled, autoFocus = false }: { kind: ItemKind; id: string; onScheduled?: () => void; autoFocus?: boolean }) {
  const t = useTranslations("slots");
  const locale = useLocale();
  const qc = useQueryClient();
  const slots = useSuggestedSlots(kind, id);

  const pick = async (startsAt: string, endsAt: string) => {
    try {
      const block = await createBlock({ [kind === "assignment" ? "assignmentId" : "taskId"]: id, startsAt, endsAt });
      announce(t("scheduled", { when: `${formatDate(startsAt, locale)} ${formatTime(startsAt, locale)}` }), async () => {
        await deleteBlock(block.id).catch(() => toastError(t("undoFailed")));
        invalidatePlanning(qc);
      });
      invalidatePlanning(qc);
      void qc.invalidateQueries({ queryKey: qk.slots(kind, id) });
      onScheduled?.();
    } catch {
      toastError(t("failed"));
    }
  };

  if (slots.isPending) return <div className="h-24 animate-pulse rounded-tile bg-paper" />;
  if (slots.isError) return <p className="text-meta text-muted">{t("error")}</p>;
  if (slots.data.slots.length === 0) return <p className="rounded-tile bg-paper p-3 text-meta text-muted">{t("none")}</p>;
  return (
    <div>
      <p className="text-meta text-muted">{t("hint", { length: formatMinutes(slots.data.minutes, locale) })}</p>
      <ul className="mt-2 grid gap-1.5">
        {slots.data.slots.map((s, n) => (
          <li key={s.startsAt}>
            <button
              type="button"
              autoFocus={autoFocus && n === 0}
              onClick={() => pick(s.startsAt, s.endsAt)}
              className="flex w-full items-center gap-3 rounded-tile bg-paper px-3 py-2.5 text-start hover:bg-accent-soft focus-visible:shadow-(--focus-ring) focus-visible:outline-none"
            >
              <CalendarPlus className="size-4 text-muted" aria-hidden />
              <span className="flex-1 font-semibold">{formatDate(s.startsAt, locale)}</span>
              <span className="font-mono text-meta">
                <bdi dir="ltr">{formatTime(s.startsAt, locale)}–{formatTime(s.endsAt, locale)}</bdi>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
