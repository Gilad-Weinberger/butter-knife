"use client";
import { Check, Laptop, Puzzle } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/Button";
import { CourseDot } from "@/components/ui/CourseDot";
import { useActiveSemester, useItems, useMe, usePatchMe, useSemesters } from "@/lib/api-client/queries";
import { canUseExtension } from "@/lib/extension/bridge";
import { CoursesStep } from "./CoursesStep";
import { FacultyStep } from "./FacultyStep";
import { ExtensionStep } from "./ExtensionStep";
import { FeedStep } from "./FeedStep";
import { GrppStep } from "./GrppStep";
import { OnboardingFrame } from "./OnboardingFrame";
import { EXTENSION_ONLY } from "@/shared/domain/plugins";
import { isOpen } from "@/shared/domain/status";
import { nextStep, type OnboardingPath, type OnboardingStepId } from "./steps";
import { ToolsStep } from "./ToolsStep";
import { useOnboardingFlow } from "./use-path";

export function OnboardingWizard({ step }: { step: OnboardingStepId }) {
  switch (step) {
    case "language":
      return <LanguageStep />;
    case "semester":
      return <SemesterStep />;
    case "faculty":
      return <FacultyStep />;
    case "tools":
      return <ToolsStep />;
    case "cheesefork":
      return <FeedStep kind="cheesefork" step="cheesefork" />;
    case "method":
      return <MethodStep />;
    case "extension":
      return <ExtensionStep />;
    case "grpp":
      return <GrppStep />;
    case "moodle":
      return <FeedStep kind="moodle" step="moodle" />;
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
  const flow = useOnboardingFlow();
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
            router.push(`/app/onboarding/${nextStep("semester", flow)}`);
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

const noSubscribe = () => () => {};

/** With or without the companion extension. The answer picks the rest of the onboarding path. */
function MethodStep() {
  const t = useTranslations("onboarding.method");
  const to = useTranslations("onboarding");
  const tp = useTranslations("plugins");
  const flow = useOnboardingFlow();
  const router = useRouter();
  const me = useMe();
  const patch = usePatchMe();
  // The extension only runs in desktop Chromium. The server renders "unsupported" until hydration.
  const supported = useSyncExternalStore(noSubscribe, canUseExtension, () => false);
  const [choice, setChoice] = useState<OnboardingPath | null>(null);
  const value: OnboardingPath = choice ?? me.data?.prefs.onboardingPath ?? (supported ? "with" : "without");
  const options: Array<{ id: OnboardingPath; disabled: boolean }> = [
    { id: "with", disabled: !supported },
    { id: "without", disabled: false },
  ];
  const names = (ids: typeof flow.tools) => ids.map((id) => tp(`${id}.name`)).join(", ");
  const extensionOnly = flow.tools.filter((id) => EXTENSION_ONLY.includes(id));
  const byHand = flow.tools.filter((id) => !EXTENSION_ONLY.includes(id));
  return (
    <OnboardingFrame
      step="method"
      title={t("title")}
      subtitle={t("sub")}
      footer={
        <Button
          disabled={patch.isPending || me.isPending}
          onClick={async () => {
            await patch.mutateAsync({ prefs: { onboardingPath: value } });
            router.push(`/app/onboarding/${nextStep("method", { ...flow, path: value })}`);
          }}
        >
          {to("continue")}
        </Button>
      }
    >
      <div role="radiogroup" aria-label={t("title")} className="grid gap-3">
        {options.map((o) => (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={value === o.id}
            disabled={o.disabled}
            onClick={() => setChoice(o.id)}
            className="group flex flex-col items-start gap-1.5 rounded-tile bg-paper p-5 text-start outline-none focus-visible:shadow-(--focus-ring) disabled:opacity-60 aria-checked:bg-ink aria-checked:text-bg"
          >
            <span className="flex w-full items-center gap-2">
              {o.id === "with" ? <Puzzle className="size-5" aria-hidden /> : <Laptop className="size-5" aria-hidden />}
              <span className="flex-1 font-display text-title font-black">{t(`${o.id}.title`)}</span>
              {o.id === "with" && supported && (
                <span className="rounded-pill bg-accent-soft px-2 py-0.5 text-meta font-semibold text-accent-ink">{t("recommended")}</span>
              )}
              {value === o.id && <Check className="size-5" aria-hidden />}
            </span>
            <span className="text-meta">{o.id === "with" ? t("with.body", { tools: names(flow.tools) }) : byHand.length ? t("without.body", { tools: names(byHand) }) : null}</span>
            {o.id === "without" && extensionOnly.length > 0 && <span className="text-meta font-semibold">{t("without.missing", { tools: names(extensionOnly) })}</span>}
            <span className="text-meta opacity-75">{t(`${o.id}.data`)}</span>
          </button>
        ))}
      </div>
      {!supported && <p className="mt-3 text-meta text-muted">{t("unsupported")}</p>}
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
  const open = (items.data?.items ?? []).filter((i) => isOpen(i.status) && !i.removed);
  // Until the items arrive, three blank cards fan out, so the animation starts on first paint.
  // Cards are keyed by position: the real items then fill them in without replaying it.
  const fan: Array<(typeof open)[number] | null> = items.isPending ? [null, null, null] : open.slice(0, 3);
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
            key={n}
            className="card-fan absolute inset-x-6 top-4 rounded-tile bg-paper p-4 shadow-md"
            style={{ "--fan": n - (fan.length - 1) / 2 } as React.CSSProperties}
          >
            {i ? (
              <>
                <div className="flex items-center gap-2 text-meta text-muted">
                  {i.course && <CourseDot index={i.course.colorIndex} />}
                  <span dir="ltr">{i.course?.number}</span>
                </div>
                <p className="mt-1 line-clamp-2 font-semibold">{i.title}</p>
              </>
            ) : (
              <div aria-hidden className="grid gap-2 py-1">
                <span className="h-3 w-16 rounded-pill bg-line" />
                <span className="h-4 w-3/4 rounded-pill bg-line" />
              </div>
            )}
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
