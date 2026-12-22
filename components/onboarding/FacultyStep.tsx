"use client";
import { Check, Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { useMe, usePatchMe } from "@/lib/api-client/queries";
import type { PatchMe } from "@/shared/contracts/me";
import { FACULTIES, type Faculty } from "@/shared/domain/faculty";
import { OnboardingFrame } from "./OnboardingFrame";
import { nextStep } from "./steps";
import { useOnboardingFlow } from "./use-path";

/** The student's Technion faculty. It decides which tools the next step offers (grades.cs: Computer Science only). */
export function FacultyStep() {
  const t = useTranslations("onboarding");
  const tf = useTranslations("faculties");
  const router = useRouter();
  const me = useMe();
  const patch = usePatchMe();
  const flow = useOnboardingFlow();
  const [choice, setChoice] = useState<Faculty | null>(null);
  const [query, setQuery] = useState("");
  const [error, setError] = useState(false);
  const value = choice ?? me.data?.faculty ?? null;
  const q = query.trim().toLowerCase();
  const list = FACULTIES.filter((f) => f === "other" || !q || tf(f).toLowerCase().includes(q));

  const save = async () => {
    if (!value || !me.data) return;
    setError(false);
    const body: PatchMe = { faculty: value };
    // Tools picked before, as another faculty: grades.cs is a default for Computer Science.
    const tools = me.data.prefs.onboardingTools;
    if (value === "computer_science" && me.data.faculty !== value && tools && !tools.includes("grpp")) body.prefs = { onboardingTools: [...tools, "grpp"] };
    try {
      await patch.mutateAsync(body);
      setChoice(null);
      setQuery("");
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
        <Button disabled={!value || patch.isPending || me.isPending} onClick={() => void save()}>
          {t("continue")}
        </Button>
      }
    >
      <div className="flex items-center gap-2 rounded-input bg-paper px-3 ring-within">
        <Search className="size-4 text-muted" aria-hidden />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("faculty.search")}
          aria-label={t("faculty.search")}
          autoComplete="off"
          className="h-12 w-full bg-transparent text-body outline-none"
        />
      </div>
      <div role="radiogroup" aria-label={t("faculty.title")} className="mt-3 grid max-h-96 gap-1.5 overflow-y-auto p-1">
        {list.map((f) => (
          <button
            key={f}
            type="button"
            role="radio"
            aria-checked={value === f}
            onClick={() => setChoice(f)}
            className="flex min-h-12 items-center justify-between gap-3 rounded-tile bg-paper px-4 py-2 text-start font-semibold outline-none focus-visible:shadow-(--focus-ring) aria-checked:bg-ink aria-checked:text-bg"
          >
            {tf(f)}
            {value === f && <Check className="size-5 shrink-0" aria-hidden />}
          </button>
        ))}
      </div>
      {error && (
        <p role="alert" className="mt-4 rounded-tile bg-overdue-tint p-3 text-overdue-ink">
          {t("errors.generic")}
        </p>
      )}
    </OnboardingFrame>
  );
}
