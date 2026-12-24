"use client";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { createBlock, deleteBlock, invalidatePlanning, patchBlock, qk } from "@/lib/api-client/queries";
import { toast, toastError } from "@/lib/stores/toast";
import type { CalendarItem } from "@/shared/contracts/planning";

type CalendarData = { items: CalendarItem[] };

export const blockIdOf = (item: CalendarItem) => item.id.replace(/^blk:/, "");

/**
 * Optimistic edits of every cached calendar range, so the grid never waits on the network
 * (re-rendering from a stale cache would snap a moved block back until the refetch).
 */
export function useBlockEdits() {
  const t = useTranslations("calendar");
  const qc = useQueryClient();
  const refresh = () => invalidatePlanning(qc);
  const editCache = (fn: (items: CalendarItem[]) => CalendarItem[]) => {
    void qc.cancelQueries({ queryKey: qk.calendar });
    qc.setQueriesData<CalendarData>({ queryKey: qk.calendar }, (d) => (d ? { ...d, items: fn(d.items) } : d));
  };
  const change = (id: string, patch: Partial<CalendarItem>) => editCache((xs) => xs.map((i) => (i.id === id ? { ...i, ...patch } : i)));
  const remove = (id: string) => editCache((xs) => xs.filter((i) => i.id !== id));

  /** Deletes a planned block. Undo makes it again, with its note and its done mark. */
  const deleteWithUndo = async (item: CalendarItem) => {
    remove(item.id);
    try {
      await deleteBlock(blockIdOf(item));
    } catch {
      editCache((xs) => (xs.some((i) => i.id === item.id) ? xs : [...xs, item]));
      toastError(t("deleteFailed"));
      refresh();
      return;
    }
    refresh();
    const { refKind, refId } = item;
    if (!refKind || !refId) return void toast(t("deleted"));
    toast(t("deleted"), async () => {
      try {
        const block = await createBlock({ [refKind === "assignment" ? "assignmentId" : "taskId"]: refId, startsAt: item.start, endsAt: item.end, note: item.label });
        editCache((xs) => [...xs, { ...item, id: `blk:${block.id}` }]);
        if (item.done) await patchBlock(block.id, { done: true });
      } catch {
        toastError(t("undoFailed"));
      }
      refresh();
    });
  };

  return { refresh, editCache, change, remove, deleteWithUndo };
}
