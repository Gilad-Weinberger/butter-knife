"use client";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { FacultyPicker } from "@/components/settings/FacultyPicker";
import { Button } from "@/components/ui/Button";
import { useMe, usePatchMe } from "@/lib/api-client/queries";
import type { PatchMe } from "@/shared/contracts/me";
import type { Faculty } from "@/shared/domain/faculty";
import { OnboardingFrame } from "./OnboardingFrame";
import { nextStep } from "./steps";
import { useOnboardingFlow } from "./use-path";

/** The student's Technion faculties, up to three. They decide which tools the next step offers (grades.cs: Computer Science only). */
export function FacultyStep() {
  const t = useTranslations("onboarding");
  const router = useRouter();
  const me = useMe();
  const patch = usePatchMe();
  const flow = useOnboardingFlow();
  const [choice, setChoice] = useState<Faculty[] | null>(null);
  const [error, setError] = useState(false);
  const value = choice ?? me.data?.faculties ?? [];

  const save = async () => {
    if (!value.length || !me.data) return;
    setError(false);
    const body: PatchMe = { faculties: value };
    // Tools picked before, without this faculty: grades.cs is a default for Computer Science.
    const tools = me.data.prefs.onboardingTools;
    if (value.includes("computer_science") && !me.data.faculties.includes("computer_science") && tools && !tools.includes("grpp")) body.prefs = { onboardingTools: [...tools, "grpp"] };
    try {
      await patch.mutateAsync(body);
      setChoice(null);
      router.push(`/app/onboarding/${nextStep("faculty", flow)}`);
    } catch {
      setError(true);
    }
  };

  return (
    <OnboardingFrame
      step="faculty"
      title={t("faculty.title")}
      subtitle={t("faculty.sub")}
      footer={
        <Button disabled={!value.length || patch.isPending || me.isPending} onClick={() => void save()}>
          {t("continue")}
        </Button>
      }
    >
      <FacultyPicker label={t("faculty.title")} value={value} onChange={setChoice} disabled={patch.isPending || me.isPending} />
      {error && (
        <p role="alert" className="mt-4 rounded-tile bg-overdue-tint p-3 text-overdue-ink">
          {t("errors.generic")}
        </p>
      )}
    </OnboardingFrame>
  );
}
