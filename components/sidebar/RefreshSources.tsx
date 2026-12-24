"use client";
import { useQueryClient } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { useTranslations } from "next-intl";
import { ApiError } from "@/lib/api-client/fetcher";
import { invalidatePlanning, useFeeds, useRefreshFeed } from "@/lib/api-client/queries";
import { syncGradescope, type GradescopeSyncResult } from "@/lib/extension/gradescope-sync";
import { useGradescopeReady } from "@/lib/extension/use-gradescope-ready";
import { useWebworkReady } from "@/lib/extension/use-webwork-ready";
import { syncWebwork, type WebworkSyncResult } from "@/lib/extension/webwork-sync";
import type { RefreshTool } from "@/lib/refresh-progress";
import { useRefresh } from "@/lib/stores/refresh";
import { announce, toastError } from "@/lib/stores/toast";

const wwOk = (r: WebworkSyncResult) => r.status === "ok" || r.status === "none";
const gsOk = (r: GradescopeSyncResult) => r.status === "ok";

/**
 * Syncs Moodle (deadlines, submissions and files) and GR++ on our server, and WebWork and Gradescope
 * through the extension, right now, without waiting for the background schedules. RefreshProgress shows how far it is.
 */
export function RefreshSources() {
  const t = useTranslations("sidebar");
  const qc = useQueryClient();
  const { ready: canWebwork, semester } = useWebworkReady();
  const { ready: canGradescope } = useGradescopeReady();
  const feeds = useFeeds();
  const refreshFeed = useRefreshFeed();
  const busy = useRefresh((s) => s.phase !== "idle");
  const grppFeeds = (feeds.data ?? []).filter((f) => f.kind === "grpp" && f.semester === semester);
  const usable = (kind: string) => (feeds.data ?? []).filter((f) => f.kind === kind && f.semester === semester && f.status !== "broken" && f.status !== "expired");
  const moodleFeeds = [...usable("moodle"), ...usable("moodle_ws")];
  if (moodleFeeds.length === 0 && !canWebwork && !canGradescope && grppFeeds.length === 0) return null;

  const run = async () => {
    const { start, finish, end } = useRefresh.getState();
    const tools: RefreshTool[] = [...moodleFeeds.map(() => "moodle" as const), ...grppFeeds.map(() => "grpp" as const)];
    if (canWebwork) tools.push("webwork");
    if (canGradescope) tools.push("gradescope");
    if (!start(tools)) return;
    announce(t("refreshStarted"));

    /** Reports the step's end to the progress, and passes the result on. */
    const track = async <T,>(step: number, work: Promise<T>, good: (r: T) => boolean = () => true): Promise<T> => {
      try {
        const r = await work;
        finish(step, good(r));
        return r;
      } catch (e) {
        finish(step, false);
        throw e;
      }
    };
    /** The server answers normally even when it couldn't read the site: the feed says so. */
    const syncFeed = async (id: string) => {
      const feed = await refreshFeed.mutateAsync(id);
      if (feed.lastErrorClass) throw new Error(`sync failed: ${feed.lastErrorClass}`);
    };
    /** The calendar first: it brings new homework, which the second one finds the files of. */
    const syncMoodle = async () => {
      const failed: unknown[] = [];
      for (const [i, f] of moodleFeeds.entries()) await track(i, syncFeed(f.id)).catch((e: unknown) => failed.push(e));
      if (failed.length > 0) throw failed[0];
    };

    let ok = false;
    try {
      const [ww, gs, ...grpp] = await Promise.allSettled([
        canWebwork && semester ? track(tools.indexOf("webwork"), syncWebwork(semester), wwOk) : Promise.resolve(null),
        canGradescope && semester ? track(tools.indexOf("gradescope"), syncGradescope(semester), gsOk) : Promise.resolve(null),
        ...grppFeeds.map((f, i) => track(moodleFeeds.length + i, syncFeed(f.id))),
        syncMoodle(),
      ]);
      const failures = [ww, gs, ...grpp].filter((r): r is PromiseRejectedResult => r.status === "rejected");
      const wwFailed = ww.status === "fulfilled" && ww.value !== null && !wwOk(ww.value);
      const gsFailed = gs.status === "fulfilled" && gs.value !== null && !gsOk(gs.value);
      if (failures.some((f) => f.reason instanceof ApiError && f.reason.code === "rate_limited")) toastError(t("refreshRateLimited"));
      else if (failures.length > 0 || wwFailed || gsFailed) toastError(t("refreshFailed"));
      else {
        ok = true;
        announce(t("refreshDone"));
      }
    } finally {
      invalidatePlanning(qc);
      end(ok);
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
