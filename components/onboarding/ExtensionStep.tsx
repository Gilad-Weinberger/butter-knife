"use client";
import { useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, CircleAlert, Loader2, Puzzle, RotateCcw } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { qk, useActiveSemester, useCreateFeed, useFeeds, useMe, usePatchMe } from "@/lib/api-client/queries";
import { EXTENSION_STORE_URL, ExtensionError, captureGrppLink } from "@/lib/extension/bridge";
import { useExtension } from "@/lib/extension/use-extension";
import { syncWebwork, type WebworkSyncResult } from "@/lib/extension/webwork-sync";
import type { MoodleStatusFinish } from "@/shared/contracts/moodle-status";
import { MoodleAutoConnect } from "./MoodleAutoConnect";
import { MoodleStatusDone } from "./MoodleStatusConnect";
import { OnboardingFrame } from "./OnboardingFrame";
import { nextStep } from "./steps";
import { useOnboardingFlow } from "./use-path";

type Attempt = "idle" | "failed";
type WebworkState = WebworkSyncResult | "running" | null;

/** Runs `fn` once when `when` becomes true (safe under React's development double mount). */
function useStartOnce(when: boolean, fn: () => void) {
  const started = useRef(false);
  useEffect(() => {
    if (!when || started.current) return;
    const t = setTimeout(() => {
      started.current = true;
      fn();
    }, 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [when]);
}

/**
 * The "with the extension" path: once the extension is added, everything starts by itself,
 * in order: Moodle (one sign-in) → WebWork (nothing to click) → GR++ (sign in, then Settings →
 * Auto-update). Whatever doesn't connect here gets its manual step next (see steps.ts).
 */
export function ExtensionStep() {
  const t = useTranslations("onboarding.extension");
  const to = useTranslations("onboarding");
  const router = useRouter();
  const qc = useQueryClient();
  const semester = useActiveSemester();
  const me = useMe();
  const feeds = useFeeds();
  const patch = usePatchMe();
  const { needs } = useOnboardingFlow();
  const ext = useExtension(2000);
  const [moodleDone, setMoodleDone] = useState<MoodleStatusFinish | null>(null);
  const [moodle, setMoodle] = useState<Attempt>("idle");
  const [webworkRun, setWebwork] = useState<WebworkState>(null);
  const [grpp, setGrpp] = useState<Attempt>("idle");

  const live = (kind: string) => Boolean(feeds.data?.some((f) => f.kind === kind && f.semester === semester && f.status !== "broken" && f.status !== "expired"));
  const moodleConnected = Boolean(moodleDone) || live("moodle_ws");
  const grppConnected = live("grpp");
  const grppSkipped = (me.data?.prefs.skippedOnboardingSteps ?? []).includes("grpp");
  const ready = Boolean(ext.installed && semester && feeds.data && me.data);

  // Without Moodle there is nothing to read WebWork with: that counts as finished.
  const webwork: WebworkState = webworkRun ?? (moodle === "failed" && !moodleConnected ? { status: "no-moodle" } : null);
  const moodleFinished = moodleConnected || moodle === "failed";
  const webworkFinished = webwork !== null && webwork !== "running";
  const grppFinished = grppConnected || grppSkipped || grpp === "failed";
  const allFinished = moodleFinished && webworkFinished && grppFinished;
  const missing = [needs.moodle && moodleFinished ? t("summary.moodle") : null, needs.grpp && grppFinished ? t("summary.grpp") : null].filter(Boolean);

  // 2. WebWork: as soon as Moodle is connected; without Moodle there is nothing to read it with.
  const runWebwork = async () => {
    if (!semester) return;
    setWebwork("running");
    try {
      const r = await syncWebwork(semester);
      setWebwork(r);
      if (r.status === "ok") void qc.invalidateQueries({ queryKey: qk.items });
    } catch {
      setWebwork({ status: "failed" });
    }
  };
  useStartOnce(ready && moodleConnected, () => void runWebwork());

  const next = () => router.push(`/app/onboarding/${nextStep("extension", "with", needs)}`);
  const withoutIt = async () => {
    await patch.mutateAsync({ prefs: { onboardingPath: "without" } }).catch(() => undefined);
    router.push("/app/onboarding/moodle");
  };
  const skipGrpp = async () => {
    const skipped = new Set(me.data?.prefs.skippedOnboardingSteps ?? []);
    skipped.add("grpp");
    await patch.mutateAsync({ prefs: { skippedOnboardingSteps: [...skipped] } }).catch(() => undefined);
  };

  return (
    <OnboardingFrame
      step="extension"
      title={t("title")}
      subtitle={t("sub")}
      footer={
        allFinished ? (
          <Button onClick={next}>{to("continue")}</Button>
        ) : !ext.installed ? (
          <Button variant="ghost" onClick={withoutIt} disabled={patch.isPending}>
            {t("without")}
          </Button>
        ) : (
          <Button variant="ghost" onClick={next}>
            {t("finishLater")}
          </Button>
        )
      }
    >
      <ol className="grid list-none gap-5">
        <Item n={1} state={ext.installed ? "done" : "todo"} title={t("installTitle")}>
          {ext.installed ? (
            <p className="text-meta text-muted">{t("installed", { version: ext.version ?? "" })}</p>
          ) : (
            <>
              <p className="text-meta">{t("installBody")}</p>
              <div className="mt-2 flex flex-wrap items-center gap-3">
                <a
                  href={EXTENSION_STORE_URL ?? "/app/extension"}
                  target="_blank"
                  rel={EXTENSION_STORE_URL ? "noopener noreferrer" : "noopener"}
                  className="inline-flex h-10 items-center gap-2 rounded-pill bg-ink px-5 font-semibold text-bg outline-none hover:opacity-90 focus-visible:shadow-(--focus-ring)"
                >
                  <Puzzle className="size-4" aria-hidden />
                  {t("get")}
                </a>
                <span className="inline-flex items-center gap-2 text-meta text-muted" role="status">
                  <Loader2 className="size-3.5 animate-spin" aria-hidden />
                  {t("waitingInstall")}
                </span>
              </div>
              <p className="mt-2 text-meta text-muted">{t("autoNote")}</p>
            </>
          )}
        </Item>

        <Item n={2} state={moodleConnected ? "done" : moodle === "failed" ? "failed" : "todo"} title={t("moodleTitle")}>
          {moodleDone ? (
            <MoodleStatusDone result={moodleDone} />
          ) : moodleConnected ? (
            <p className="text-meta text-muted">{t("alreadyConnected")}</p>
          ) : ready ? (
            <MoodleAutoConnect semester={semester ?? undefined} autoStart manual={false} onDone={setMoodleDone} onFailed={() => setMoodle("failed")} />
          ) : (
            <p className="text-meta text-muted">{t("afterInstall")}</p>
          )}
          {moodle === "failed" && !moodleConnected && <p className="mt-1 text-meta text-muted">{t("laterByHand")}</p>}
        </Item>

        <Item n={3} state={webwork !== null && webwork !== "running" ? (webwork.status === "ok" || webwork.status === "none" ? "done" : "failed") : "todo"} title={t("webworkTitle")}>
          <WebworkStatus state={webwork} moodleConnected={moodleConnected} onRetry={runWebwork} />
        </Item>

        <Item n={4} state={grppConnected ? "done" : grpp === "failed" ? "failed" : "todo"} title={t("grppTitle")}>
          {grppConnected ? (
            <p className="text-meta text-muted">{t("grppConnected")}</p>
          ) : grppSkipped ? (
            <p className="text-meta text-muted">{t("grppSkipped")}</p>
          ) : ready ? (
            <GrppAutoConnect semester={semester} autoStart={webworkFinished} onFailed={() => setGrpp("failed")} onSkip={skipGrpp} />
          ) : (
            <p className="text-meta text-muted">{t("afterInstall")}</p>
          )}
          {grpp === "failed" && !grppConnected && <p className="mt-1 text-meta text-muted">{t("laterByHand")}</p>}
        </Item>
      </ol>

      {allFinished && (
        <p className="mt-6 rounded-tile bg-paper p-3 text-meta" role="status">
          {missing.length ? t("summary.next", { items: missing.join(", ") }) : t("summary.all")}
        </p>
      )}
    </OnboardingFrame>
  );
}

function Item({ n, state, title, children }: { n: number; state: "todo" | "done" | "failed"; title: string; children: ReactNode }) {
  return (
    <li className="flex gap-3">
      {state === "done" ? (
        <CheckCircle2 className="size-7 shrink-0 text-pickle" aria-hidden />
      ) : state === "failed" ? (
        <CircleAlert className="size-7 shrink-0 text-overdue-ink" aria-hidden />
      ) : (
        <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-pill bg-ink text-meta font-bold text-bg">
          {n}
        </span>
      )}
      <div className="min-w-0 flex-1 pt-0.5">
        <p className="font-semibold">{title}</p>
        <div className="mt-1">{children}</div>
      </div>
    </li>
  );
}

function WebworkStatus({ state, moodleConnected, onRetry }: { state: WebworkState; moodleConnected: boolean; onRetry: () => void }) {
  const t = useTranslations("onboarding.extension.webwork");
  if (state !== null && state !== "running") {
    if (state.status === "ok") return <p className="text-meta text-muted">{t("ok", { sets: state.sets, courses: state.courses })}</p>;
    if (state.status === "none") return <p className="text-meta text-muted">{t("none")}</p>;
    if (state.status === "no-moodle") return <p className="text-meta text-muted">{t("noMoodle")}</p>;
    return (
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-meta text-overdue-ink">{state.status === "timeout" ? t("timeout") : t("failed")}</p>
        <button type="button" onClick={onRetry} className="inline-flex items-center gap-1 text-meta font-semibold underline">
          <RotateCcw className="size-3.5" aria-hidden />
          {t("retry")}
        </button>
      </div>
    );
  }
  if (!moodleConnected) return <p className="text-meta text-muted">{t("afterMoodle")}</p>;
  return (
    <p className="inline-flex items-center gap-2 text-meta" role="status">
      <Loader2 className="size-3.5 animate-spin" aria-hidden />
      {t("running")}
    </p>
  );
}

/** GR++ through the extension: GR++ opens by itself; the student signs in and opens Settings → Auto-update. */
function GrppAutoConnect({ semester, autoStart, onFailed, onSkip }: { semester: string | null; autoStart: boolean; onFailed: () => void; onSkip: () => void }) {
  const t = useTranslations("onboarding.extension.grpp");
  const tg = useTranslations("onboarding.grpp");
  const create = useCreateFeed();
  const [phase, setPhase] = useState<"idle" | "waiting" | "connecting">("idle");
  const [error, setError] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);
  const b = (chunks: ReactNode) => <strong className="font-semibold">{chunks}</strong>;

  const fail = (message: string) => {
    setError(message);
    setPhase("idle");
    onFailed();
  };

  const run = async () => {
    if (!semester) return;
    abort.current?.abort();
    const ctrl = new AbortController();
    abort.current = ctrl;
    setError(null);
    setPhase("waiting");
    try {
      const out = await captureGrppLink(ctrl.signal);
      if (out.kind !== "link") return fail(out.kind === "timeout" ? tg("errors.timeout") : tg("errors.closed"));
      setPhase("connecting");
      const res = await create.mutateAsync({ kind: "grpp", url: out.link, semester });
      if (res.firstSync.result === "failed") return fail(tg("errors.auth"));
      setPhase("idle");
    } catch (e) {
      if (ctrl.signal.aborted) return;
      fail(e instanceof ExtensionError && e.code === "bad_request" ? tg("errors.oldExtension") : tg("errors.auth"));
    }
  };
  useStartOnce(autoStart, () => void run());

  return (
    <div className="grid gap-2">
      <p className="text-meta">{t.rich("body", { b })}</p>
      <div className="flex flex-wrap items-center gap-3">
        {phase === "idle" ? (
          <>
            {autoStart && (
              <Button variant="ghost" onClick={run}>
                <RotateCcw className="size-4" aria-hidden />
                {t("retry")}
              </Button>
            )}
            <button type="button" onClick={onSkip} className="text-meta text-muted underline">
              {tg("notCs")}
            </button>
          </>
        ) : (
          <>
            <span className="inline-flex h-10 items-center gap-2 font-semibold" role="status">
              <Loader2 className="size-4 animate-spin" aria-hidden />
              {phase === "waiting" ? tg("autoWaiting") : t("connecting")}
            </span>
            {phase === "waiting" && (
              <button
                type="button"
                className="text-meta text-muted underline"
                onClick={() => {
                  abort.current?.abort();
                  fail(tg("errors.closed"));
                }}
              >
                {tg("cancel")}
              </button>
            )}
          </>
        )}
      </div>
      {!autoStart && <p className="text-meta text-muted">{t("waitingTurn")}</p>}
      {error && (
        <p role="alert" className="rounded-tile bg-overdue-tint p-3 text-meta text-overdue-ink">
          {error}
        </p>
      )}
    </div>
  );
}
