"use client";
import { useTranslations } from "next-intl";
import { ApiError } from "@/lib/api-client/fetcher";
import { usePatchState, type ItemKind } from "@/lib/api-client/queries";
import { announce, toastError } from "@/lib/stores/toast";
import type { PatchState, StateResult } from "@/shared/contracts/planning";

/**
 * Saves status / progress / estimate (optimistic via usePatchState) and reports the
 * server's coupling and version conflicts as toasts. Shared by the peek controls and
 * the sidebar card. Resolves to the result, or null when the save failed.
 */
export function useSendState(kind: ItemKind, id: string, version: number) {
  const t = useTranslations("item");
  const ts = useTranslations("status");
  const patch = usePatchState(kind, id);
  const send = async (body: PatchState): Promise<StateResult | null> => {
    try {
      const res = await patch.mutateAsync({ patch: body, version });
      if (res.coupled.includes("status")) announce(t("coupledStatus", { status: ts(res.status) }));
      if (res.coupled.includes("progress")) announce(t("coupledProgress", { progress: res.progress }));
      return res;
    } catch (e) {
      toastError(e instanceof ApiError && e.code === "version_conflict" ? t("conflict") : t("saveFailed"));
      return null;
    }
  };
  return { send, isPending: patch.isPending };
}
