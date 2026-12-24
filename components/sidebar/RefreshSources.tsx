"use client";
import { useQueryClient } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { ApiError } from "@/lib/api-client/fetcher";
import { invalidatePlanning, useFeeds, useRefreshFeed } from "@/lib/api-client/queries";
import { syncGradescope } from "@/lib/extension/gradescope-sync";
import { useGradescopeReady } from "@/lib/extension/use-gradescope-ready";
import { useWebworkReady } from "@/lib/extension/use-webwork-ready";
import { syncWebwork } from "@/lib/extension/webwork-sync";
import { toastError } from "@/lib/stores/toast";

/**
 * Syncs Moodle (deadlines, submissions and files) and GR++ on our server, and WebWork and Gradescope
 * through the extension, right now, without waiting for the background schedules.
 */
export function RefreshSources() {
  const t = useTranslations("sidebar");
  const qc = useQueryClient();
  const { ready: canWebwork, semester } = useWebworkReady();
  const { ready: canGradescope } = useGradescopeReady();
  const feeds = useFeeds();
  const refreshFeed = useRefreshFeed();
  const [busy, setBusy] = useState(false);
  const grppFeeds = (feeds.data ?? []).filter((f) => f.kind === "grpp" && f.semester === semester);
  const usable = (kind: string) => (feeds.data ?? []).filter((f) => f.kind === kind && f.semester === semester && f.status !== "broken" && f.status !== "expired");
  const moodleFeeds = [...usable("moodle"), ...usable("moodle_ws")];
  if (moodleFeeds.length === 0 && !canWebwork && !canGradescope && grppFeeds.length === 0) return null;

  /** The calendar first: it brings new homework, which the second one finds the files of. */
  const syncMoodle = async () => {
    const failed: unknown[] = [];
    for (const f of moodleFeeds) await refreshFeed.mutateAsync(f.id).catch((e: unknown) => failed.push(e));
    if (failed.length > 0) throw failed[0];
  };

  const run = async () => {
    setBusy(true);
    try {
      const [ww, gs, ...grpp] = await Promise.allSettled([
        canWebwork && semester ? syncWebwork(semester) : Promise.resolve(null),
        canGradescope && semester ? syncGradescope(semester) : Promise.resolve(null),
        ...grppFeeds.map((f) => refreshFeed.mutateAsync(f.id)),
        syncMoodle(),
      ]);
      const failures = [ww, gs, ...grpp].filter((r): r is PromiseRejectedResult => r.status === "rejected");
      const wwFailed = ww.status === "fulfilled" && ww.value !== null && ww.value.status !== "ok" && ww.value.status !== "none";
      const gsFailed = gs.status === "fulfilled" && gs.value !== null && gs.value.status !== "ok";
      if (failures.some((f) => f.reason instanceof ApiError && f.reason.code === "rate_limited")) toastError(t("refreshRateLimited"));
      else if (failures.length > 0 || wwFailed || gsFailed) toastError(t("refreshFailed"));
    } finally {
      invalidatePlanning(qc);
      setBusy(false);
    }
  };

  return (
    <button
      type="button"
      onClick={() => void run()}
      disabled={busy}
      aria-label={t("refreshSources")}
      title={t("refreshSources")}
      className="grid size-8 shrink-0 place-items-center rounded-pill text-muted hover:bg-paper hover:text-ink focus-visible:shadow-(--focus-ring) disabled:cursor-progress"
    >
      <RefreshCw className={`size-4 ${busy ? "animate-spin" : ""}`} aria-hidden />
    </button>
  );
}
