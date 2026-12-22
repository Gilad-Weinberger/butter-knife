"use client";
import { CheckCircle2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { GrppFields, GrppResult, GrppSubmit, useGrppForm } from "@/components/connect/grpp-form";
import { Button } from "@/components/ui/Button";
import { useActiveSemester, useFeeds } from "@/lib/api-client/queries";
import { OnboardingFrame } from "./OnboardingFrame";
import { nextStep } from "./steps";
import { useOnboardingFlow } from "./use-path";
import { useSkip } from "./use-skip";

/** GR++ (grades.cs) by hand or through the extension: see components/connect/grpp-form.tsx. */
export function GrppStep() {
  const t = useTranslations("onboarding.grpp");
  const to = useTranslations("onboarding");
  const router = useRouter();
  const semester = useActiveSemester();
  const feeds = useFeeds();
  const skip = useSkip("grpp");
  const { path, needs } = useOnboardingFlow();
  const [replace, setReplace] = useState(false);
  const next = () => router.push(`/app/onboarding/${nextStep("grpp", path, needs)}`);
  const form = useGrppForm(next);
  const existing = feeds.data?.find((f) => f.kind === "grpp" && f.semester === semester);
  const showForm = !existing || replace;

  return (
    <OnboardingFrame
      step="grpp"
      title={t("title")}
      subtitle={t("sub")}
      footer={
        <>
          {!existing && (
            <Button variant="ghost" onClick={skip}>
              {t("notCs")}
            </Button>
          )}
          {existing && !replace ? (
            <Button onClick={next}>{to("continue")}</Button>
          ) : (
            <GrppSubmit form={form} />
          )}
        </>
      }
    >
      {existing && !replace && (
        <div className="flex items-center gap-3 rounded-tile bg-paper p-4">
          <CheckCircle2 className="size-5 text-pickle" aria-hidden />
          <div className="flex-1">
            <p className="font-semibold">{to("connected")}</p>
            <p className="text-meta text-muted" dir="ltr">
              {existing.mask}
            </p>
          </div>
          <Button variant="ghost" onClick={() => setReplace(true)}>
            {to("replaceLink")}
          </Button>
        </div>
      )}

      {showForm && <GrppFields form={form} />}
      <GrppResult form={form} />
    </OnboardingFrame>
  );
}
