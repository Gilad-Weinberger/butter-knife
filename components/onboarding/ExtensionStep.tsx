"use client";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2, Play, Puzzle, RotateCcw } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { GradescopeCoursePicker } from "@/components/connect/GradescopeCoursePicker";
import { gradescopeError, useGradescopeConnect } from "@/components/connect/use-gradescope-connect";
import { Button } from "@/components/ui/Button";
import { qk, useActiveSemester, useCreateFeed, useFeeds, useMe, usePatchMe } from "@/lib/api-client/queries";
import { EXTENSION_STORE_URL, ExtensionError, captureGrppLink } from "@/lib/extension/bridge";
import { useExtension } from "@/lib/extension/use-extension";
import { useWebworkSwitch } from "@/lib/extension/use-webwork-switch";
import { syncWebwork, type WebworkSyncResult } from "@/lib/extension/webwork-sync";
import type { MoodleStatusFinish } from "@/shared/contracts/moodle-status";
import { MoodleAutoConnect } from "./MoodleAutoConnect";
import { OnboardingFrame } from "./OnboardingFrame";
import { TaskList, TaskRow, type TaskState } from "./TaskList";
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
 * The "with the extension" path. Each step says what it will do; nothing opens until the
 * student clicks "Start connecting". Then, in order: Moodle (one sign-in) → WebWork (in the
 * background) → GR++ (sign in, then Settings → Auto-update) → Gradescope (in the background, or one
 * sign-in; it has no by-hand version, so a failure only points to Settings). Each tab closes by itself and the
 * extension brings this tab back. Whatever doesn't connect here gets its manual step next (see steps.ts).
 */
export function ExtensionStep() {
  const t = useTranslations("onboarding.extension");
  const to = useTranslations("onboarding");
  const tg = useTranslations("onboarding.grpp");
  const tgs = useTranslations("plugins.gradescope");
  const router = useRouter();
  const qc = useQueryClient();
  const semester = useActiveSemester();
  const me = useMe();
  const feeds = useFeeds();
  const patch = usePatchMe();
  const { needs } = useOnboardingFlow();
  const ext = useExtension(2000);
  const webworkSwitch = useWebworkSwitch();
  const [moodleDone, setMoodleDone] = useState<MoodleStatusFinish | null>(null);
  const [moodle, setMoodle] = useState<Attempt>("idle");
  const [webworkRun, setWebwork] = useState<WebworkState>(null);
  const [grpp, setGrpp] = useState<Attempt>("idle");
  const gradescope = useGradescopeConnect(semester);
  // Nothing opens until the student asks: the tabs then open one after another.
  const [started, setStarted] = useState(false);

  const live = (kind: string) => Boolean(feeds.data?.some((f) => f.kind === kind && f.semester === semester && f.status !== "broken" && f.status !== "expired"));
  const moodleConnected = Boolean(moodleDone) || live("moodle_ws");
  const grppConnected = live("grpp");
  const grppSkipped = (me.data?.prefs.skippedOnboardingSteps ?? []).includes("grpp");
  const gsSkipped = (me.data?.prefs.skippedOnboardingSteps ?? []).includes("gradescope");
  const ready = Boolean(ext.installed && semester && feeds.data && me.data);

  // Without Moodle there is nothing to read WebWork with: that counts as finished.
  const webwork: WebworkState = webworkRun ?? (moodle === "failed" && !moodleConnected ? { status: "no-moodle" } : null);
  const moodleFinished = moodleConnected || moodle === "failed";
  const webworkFinished = webwork !== null && webwork !== "running";
  const grppFinished = grppConnected || grppSkipped || grpp === "failed";
  const gsRun = gradescope.state;
  const gsConnected = (gsRun !== null && gsRun !== "running" && gsRun.status === "ok") || (gsRun === null && live("gradescope"));
  const gsError = gradescopeError(gsRun);
  const gsFinished = gsConnected || (gsSkipped && gsRun !== "running") || gsError !== null;
  const allFinished = moodleFinished && webworkFinished && grppFinished && gsFinished;
  const missing = [needs.moodle && moodleFinished ? t("summary.moodle") : null, needs.grpp && grppFinished ? t("summary.grpp") : null].filter(Boolean);

  // 2. WebWork: as soon as Moodle is connected; without Moodle there is nothing to read it with.
  const runWebwork = async () => {
    if (!semester) return;
    setWebwork("running");
    try {
      await webworkSwitch.setOff(false);
      const r = await syncWebwork(semester);
      setWebwork(r);
      if (r.status === "ok") void qc.invalidateQueries({ queryKey: qk.items });
    } catch {
      setWebwork({ status: "failed" });
    }
  };
  useStartOnce(started && ready && moodleConnected, () => void runWebwork());

  // 4. Gradescope: last, so the courses from CheeseFork and Moodle are there to match with.
  useStartOnce(started && ready && moodleFinished && webworkFinished && grppFinished && !gsSkipped && !live("gradescope"), () => void gradescope.run());

  const next = () => router.push(`/app/onboarding/${nextStep("extension", "with", needs)}`);
  const withoutIt = async () => {
    await patch.mutateAsync({ prefs: { onboardingPath: "without" } }).catch(() => undefined);
    router.push("/app/onboarding/moodle");
  };
  const skipStep = async (step: "grpp" | "gradescope") => {
    const skipped = new Set(me.data?.prefs.skippedOnboardingSteps ?? []);
    skipped.add(step);
    await patch.mutateAsync({ prefs: { skippedOnboardingSteps: [...skipped] } }).catch(() => undefined);
  };
  const skipGrpp = () => skipStep("grpp");
  const skipGradescope = () => {
    gradescope.cancel();
    void skipStep("gradescope");
  };

  const tm = useTranslations("onboarding.moodle.status");
  const moodleSummary = moodleDone
    ? [moodleDone.calendarCreated ? tm("doneCalendar", { count: moodleDone.assignments }) : null, tm("doneSubmitted", { count: moodleDone.submitted })].filter(Boolean).join(" ")
    : t("alreadyConnected");
  const moodleState: TaskState = moodleConnected ? "done" : !started || !ready ? "pending" : moodle === "failed" ? "failed" : "active";
  const webworkState: TaskState =
    webwork === "running"
      ? "active"
      : webwork === null
        ? "pending"
        : webwork.status === "ok" || webwork.status === "none"
          ? "done"
          : webwork.status === "no-moodle"
            ? "skipped"
            : "failed";
  const grppState: TaskState = grppConnected
    ? "done"
    : grppSkipped
      ? "skipped"
      : !started || !ready || !webworkFinished
        ? "pending"
        : grpp === "failed"
          ? "failed"
          : "active";

  const gsState: TaskState = gsConnected ? "done" : gsRun === "running" ? "active" : gsSkipped ? "skipped" : gsError ? "failed" : "pending";
  const gsAsk = gsRun !== null && gsRun !== "running" && gsRun.status === "ok" ? gsRun.ask.filter((a) => !a.otherTerm) : [];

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
      <TaskList>
        <TaskRow
          state={ext.installed ? "done" : "active"}
          title={t("installTitle")}
          status={ext.installed ? t("installed", { version: ext.version ?? "" }) : t("installBody")}
          details={
            ext.installed ? undefined : (
              <div className="flex flex-wrap items-center gap-3">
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
            )
          }
        />

        <TaskRow
          state={moodleState}
          title={t("moodleTitle")}
          status={moodleState === "done" ? moodleSummary : moodleState === "pending" ? t("plan.moodle") : moodleState === "failed" ? t("laterByHand") : undefined}
          details={
            moodleState === "active" || moodleState === "failed" ? (
              <MoodleAutoConnect semester={semester ?? undefined} autoStart compact manual={false} onDone={setMoodleDone} onFailed={() => setMoodle("failed")} />
            ) : undefined
          }
        />

        <TaskRow
          state={webworkState}
          title={t("webworkTitle")}
          status={webworkState === "pending" ? t("plan.webwork") : <WebworkStatus state={webwork} />}
          extra={
            webworkState === "failed" ? (
              <button type="button" onClick={runWebwork} className="inline-flex items-center gap-1 text-meta font-semibold underline">
                <RotateCcw className="size-3.5" aria-hidden />
                {t("webwork.retry")}
              </button>
            ) : undefined
          }
        />

        <TaskRow
          state={grppState}
          title={t("grppTitle")}
          status={
            grppState === "done"
              ? t("grppConnected")
              : grppState === "skipped"
                ? t("grppSkipped")
                : grppState === "pending"
                  ? t("plan.grpp")
                  : grppState === "failed"
                    ? t("laterByHand")
                    : undefined
          }
          extra={
            grppState === "pending" ? (
              <button type="button" onClick={skipGrpp} className="text-meta text-muted underline">
                {tg("notCs")}
              </button>
            ) : undefined
          }
          details={
            grppState === "active" || grppState === "failed" ? (
              <GrppAutoConnect semester={semester} onFailed={() => setGrpp("failed")} onSkip={skipGrpp} />
            ) : undefined
          }
        />

        <TaskRow
          last
          state={gsState}
          title="Gradescope"
          status={
            gsState === "done"
              ? gsRun !== null && gsRun !== "running" && gsRun.status === "ok" && gsRun.courses > 0
                ? t("gradescope.ok", { assignments: gsRun.assignments, courses: gsRun.courses })
                : t("gradescope.connected")
              : gsState === "active"
                ? t("gradescope.running")
                : gsState === "skipped"
                  ? t("gradescope.skipped")
                  : gsState === "failed"
                    ? `${tgs(`error.${gsError ?? "failed"}`)} ${t("gradescope.later")}`
                    : t("plan.gradescope")
          }
          extra={
            gsState === "done" ? undefined : (
              <span className="flex flex-wrap items-center gap-3">
                {gsState === "failed" && (
                  <button type="button" onClick={() => void gradescope.run()} className="inline-flex items-center gap-1 text-meta font-semibold underline">
                    <RotateCcw className="size-3.5" aria-hidden />
                    {t("webwork.retry")}
                  </button>
                )}
                {gsState !== "skipped" && gsState !== "failed" && (
                  <button type="button" onClick={skipGradescope} className="text-meta text-muted underline">
                    {t("gradescope.notMine")}
                  </button>
                )}
              </span>
            )
          }
          details={
            gsState === "done" && gsAsk.length > 0 && semester ? (
              <div className="grid gap-3">
                <p className="text-meta">{tgs("match.body")}</p>
                <GradescopeCoursePicker courses={gsAsk} semester={semester} onSaved={() => void gradescope.run()} />
              </div>
            ) : undefined
          }
        />
      </TaskList>

      {!started && (
        <div className="mt-6 flex flex-wrap items-center gap-3 rounded-tile bg-paper p-4">
          <p className="min-w-48 flex-1 text-meta">{t("startNote")}</p>
          <Button onClick={() => setStarted(true)} disabled={!ready}>
            <Play className="size-4" aria-hidden />
            {t("start")}
          </Button>
        </div>
      )}

      {allFinished && (
        <p className="mt-6 rounded-tile bg-paper p-3 text-meta" role="status">
          {missing.length ? t("summary.next", { items: missing.join(", ") }) : t(gsError && !gsConnected ? "summary.gradescopeLater" : "summary.all")}
        </p>
      )}
    </OnboardingFrame>
  );
}

function WebworkStatus({ state }: { state: WebworkState }) {
  const t = useTranslations("onboarding.extension.webwork");
  if (state === null || state === "running") return <>{t("running")}</>;
  if (state.status === "ok") return <>{t("ok", { sets: state.sets, courses: state.courses })}</>;
  if (state.status === "none") return <>{t("none")}</>;
  if (state.status === "no-moodle") return <>{t("noMoodle")}</>;
  return <>{state.status === "timeout" ? t("timeout") : t("failed")}</>;
}

/** GR++ through the extension: GR++ opens by itself; the student signs in and opens Settings → Auto-update. */
function GrppAutoConnect({ semester, onFailed, onSkip }: { semester: string | null; onFailed: () => void; onSkip: () => void }) {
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
  useStartOnce(true, () => void run());

  return (
    <div className="grid gap-2">
      <p className="text-meta">{t.rich("body", { b })}</p>
      <div className="flex flex-wrap items-center gap-3">
        {phase === "idle" ? (
          <>
            <Button variant="ghost" onClick={run}>
              <RotateCcw className="size-4" aria-hidden />
              {t("retry")}
            </Button>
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
      {error && (
        <p role="alert" className="rounded-tile bg-overdue-tint p-3 text-meta text-overdue-ink">
          {error}
        </p>
      )}
    </div>
  );
}
