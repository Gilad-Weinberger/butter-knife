"use client";
import { Check } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { CourseDot } from "@/components/ui/CourseDot";
import { useActiveSemester, useItems, usePatchMe, useSemesters } from "@/lib/api-client/queries";
import { CoursesStep } from "./CoursesStep";
import { FeedStep } from "./FeedStep";
import { OnboardingFrame } from "./OnboardingFrame";
import type { OnboardingStepId } from "./steps";

export function OnboardingWizard({ step }: { step: OnboardingStepId }) {
  switch (step) {
    case "language":
      return <LanguageStep />;
    case "semester":
      return <SemesterStep />;
    case "moodle":
      return <FeedStep kind="moodle" step="moodle" />;
    case "cheesefork":
      return <FeedStep kind="cheesefork" step="cheesefork" />;
    case "courses":
      return <CoursesStep />;
    case "done":
      return <DoneStep />;
  }
}

function LanguageStep() {
  const t = useTranslations("onboarding");
  const current = useLocale();
  const patch = usePatchMe();
  const [choice, setChoice] = useState<"he" | "en">(current === "en" ? "en" : "he");
  return (
    <OnboardingFrame
      step="language"
      title={t("languageTitle")}
      subtitle={t("languageSub")}
      footer={
        <Button
          disabled={patch.isPending}
          onClick={async () => {
            await patch.mutateAsync({ locale: choice });
            // Full navigation: the new language is rendered by the server.
            window.location.assign("/app/onboarding/semester");
          }}
        >
          {t("continue")}
        </Button>
      }
    >
      <div role="radiogroup" aria-label={t("languageTitle")} className="grid gap-2">
        {(["he", "en"] as const).map((l) => (
          <button
            key={l}
            type="button"
            role="radio"
            aria-checked={choice === l}
            lang={l}
            onClick={() => setChoice(l)}
            className="flex h-14 items-center justify-between rounded-tile bg-paper px-5 text-title font-semibold aria-checked:bg-ink aria-checked:text-bg"
          >
            {l === "he" ? "עברית" : "English"}
            {choice === l && <Check className="size-5" aria-hidden />}
          </button>
        ))}
      </div>
    </OnboardingFrame>
  );
}

function SemesterStep() {
  const t = useTranslations("onboarding");
  const locale = useLocale();
  const router = useRouter();
  const sems = useSemesters();
  const active = useActiveSemester();
  const patch = usePatchMe();
  const [choice, setChoice] = useState<string | null>(null);
  const value = choice ?? active;
  const list = (sems.data?.semesters ?? []).filter((s) => !s.isPast || s.code === active);
  return (
    <OnboardingFrame
      step="semester"
      title={t("semesterTitle")}
      subtitle={t("semesterSub")}
      footer={
        <Button
          disabled={!value || patch.isPending}
          onClick={async () => {
            if (value) await patch.mutateAsync({ currentSemester: value });
            router.push("/app/onboarding/moodle");
          }}
        >
          {t("continue")}
        </Button>
      }
    >
      {sems.isPending ? (
        <p className="text-muted">{t("loading")}</p>
      ) : (
        <div role="radiogroup" aria-label={t("semesterTitle")} className="grid gap-2">
          {list.map((s) => (
            <button
              key={s.code}
              type="button"
              role="radio"
              aria-checked={value === s.code}
              onClick={() => setChoice(s.code)}
              className="flex min-h-14 items-center justify-between gap-3 rounded-tile bg-paper px-5 py-3 text-start aria-checked:bg-ink aria-checked:text-bg"
            >
              <span>
                <span className="block text-title font-semibold">{locale === "he" ? s.nameHe : s.nameEn}</span>
                <span className="block text-meta opacity-75" dir="ltr">
                  {s.startsOn} → {s.endsOn}
                </span>
              </span>
              {s.code === sems.data?.current && <span className="rounded-pill bg-accent-soft px-2 py-0.5 text-meta font-semibold text-accent-ink">{t("currentSemester")}</span>}
            </button>
          ))}
        </div>
      )}
    </OnboardingFrame>
  );
}

function DoneStep() {
  const t = useTranslations("onboarding");
  const patch = usePatchMe();
  const items = useItems();
  const marked = useRef(false);
  useEffect(() => {
    if (marked.current) return;
    marked.current = true;
    patch.mutate({ onboarded: true });
  }, [patch]);
  const open = (items.data?.items ?? []).filter((i) => i.status !== "submitted" && !i.removed);
  const fan = open.slice(0, 3);
  return (
    <OnboardingFrame
      step="done"
      title={t("doneTitle")}
      subtitle={open.length ? t("doneSub", { count: open.length }) : t("doneSubEmpty")}
      footer={
        <Button onClick={() => window.location.assign("/app")} disabled={patch.isPending}>
          {t("toCalendar")}
        </Button>
      }
    >
      <div className="relative mx-auto h-44 max-w-sm" aria-hidden={fan.length === 0}>
        {fan.map((i, n) => (
          <div
            key={i.id}
            className="card-fan absolute inset-x-6 top-4 rounded-tile bg-paper p-4 shadow-md"
            style={{ "--fan": n - (fan.length - 1) / 2 } as React.CSSProperties}
          >
            <div className="flex items-center gap-2 text-meta text-muted">
              {i.course && <CourseDot index={i.course.colorIndex} />}
              <span dir="ltr">{i.course?.number}</span>
            </div>
            <p className="mt-1 line-clamp-2 font-semibold">{i.title}</p>
          </div>
        ))}
      </div>
      <ol className="mt-4 grid gap-2 text-body">
        {(["coach1", "coach2", "coach3"] as const).map((k, n) => (
          <li key={k} className="flex items-start gap-3 rounded-tile bg-paper p-3">
            <span className="grid size-6 shrink-0 place-items-center rounded-pill bg-accent text-meta font-bold text-accent-fg">{n + 1}</span>
            {t(k)}
          </li>
        ))}
      </ol>
    </OnboardingFrame>
  );
}
