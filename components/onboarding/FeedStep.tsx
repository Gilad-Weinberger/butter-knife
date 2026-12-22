"use client";
import { CheckCircle2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { FeedLinkFields, FeedLinkResult, FeedLinkSubmit, useFeedLinkForm } from "@/components/connect/feed-link-form";
import { Button } from "@/components/ui/Button";
import { useActiveSemester, useFeeds } from "@/lib/api-client/queries";
import type { UserFeedKind } from "@/shared/contracts/feeds";
import type { MoodleStatusFinish } from "@/shared/contracts/moodle-status";
import { MoodleChoice } from "./MoodleChoice";
import { MoodleStatusConnect, MoodleStatusDone } from "./MoodleStatusConnect";
import { OnboardingFrame } from "./OnboardingFrame";
import { nextStep, type OnboardingStepId } from "./steps";
import { useOnboardingFlow } from "./use-path";
import { useSkip } from "./use-skip";

export function FeedStep({ kind, step }: { kind: Extract<UserFeedKind, "moodle" | "cheesefork">; step: OnboardingStepId }) {
  const t = useTranslations("onboarding");
  const tf = useTranslations(`onboarding.${kind}`);
  const router = useRouter();
  const semester = useActiveSemester();
  const feeds = useFeeds();
  const skip = useSkip(step);
  const { path, needs } = useOnboardingFlow();
  const [replace, setReplace] = useState(false);
  // Moodle only: "choose" the way, the plain "calendar" link, or "status" (deadlines + submitted).
  const [mode, setMode] = useState<"choose" | "calendar" | "status">("choose");
  const [statusDone, setStatusDone] = useState<MoodleStatusFinish | null>(null);

  const existing = feeds.data?.find((f) => f.kind === kind && f.semester === semester);
  const statusFeed = feeds.data?.find((f) => f.kind === "moodle_ws" && f.semester === semester);
  const next = () => router.push(`/app/onboarding/${nextStep(step, path, needs)}`);
  const form = useFeedLinkForm(kind, next);

  const showForm = !existing || replace;

  if (kind === "moodle" && !feeds.isPending && (mode === "status" || (mode === "choose" && !existing && !replace))) {
    const ms = (k: "title" | "sub") => (mode === "status" ? tf(`status.${k}`) : tf(`choice.${k}`));
    return (
      <OnboardingFrame
        step={step}
        title={ms("title")}
        subtitle={ms("sub")}
        footer={
          statusDone ? (
            <Button onClick={next}>{t("continue")}</Button>
          ) : (
            <Button variant="ghost" onClick={skip}>
              {t("skipForNow")}
            </Button>
          )
        }
      >
        {mode === "choose" ? (
          <MoodleChoice onBasic={() => setMode("calendar")} onFull={() => setMode("status")} />
        ) : statusDone ? (
          <MoodleStatusDone result={statusDone} />
        ) : (
          <>
            <MoodleStatusConnect semester={semester ?? undefined} onDone={setStatusDone} onFallback={() => setMode("calendar")} />
            <button type="button" onClick={() => setMode("calendar")} className="mt-4 text-meta text-muted underline">
              {tf("status.changedMind")}
            </button>
          </>
        )}
      </OnboardingFrame>
    );
  }

  return (
    <OnboardingFrame
      step={step}
      title={tf("title")}
      subtitle={tf("sub")}
      footer={
        <>
          {!existing && (
            <Button variant="ghost" onClick={skip}>
              {kind === "moodle" ? t("skipForNow") : t("skip")}
            </Button>
          )}
          {existing && !replace ? (
            <Button onClick={next}>{t("continue")}</Button>
          ) : (
            <FeedLinkSubmit form={form} />
          )}
        </>
      }
    >
      {existing && !replace && (
        <div className="flex items-center gap-3 rounded-tile bg-paper p-4">
          <CheckCircle2 className="size-5 text-pickle" aria-hidden />
          <div className="flex-1">
            <p className="font-semibold">{t("connected")}</p>
            <p className="text-meta text-muted" dir="ltr">
              {existing.mask}
            </p>
          </div>
          <Button variant="ghost" onClick={() => setReplace(true)}>
            {t("replaceLink")}
          </Button>
        </div>
      )}
      {kind === "moodle" && existing && !replace && (
        <div className="mt-2 flex items-center gap-3 rounded-tile bg-paper p-4">
          <CheckCircle2 className={`size-5 ${statusFeed ? "text-pickle" : "text-muted"}`} aria-hidden />
          <p className="flex-1 text-meta">{statusFeed ? tf("status.onShort") : tf("status.offShort")}</p>
          {!statusFeed && (
            <Button variant="ghost" onClick={() => setMode("status")}>
              {tf("status.add")}
            </Button>
          )}
        </div>
      )}

      {showForm && <FeedLinkFields form={form} />}

      <FeedLinkResult form={form} />
    </OnboardingFrame>
  );
}
