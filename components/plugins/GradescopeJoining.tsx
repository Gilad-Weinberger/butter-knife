"use client";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useId } from "react";
import { invalidatePlanning, useMe, usePatchMe } from "@/lib/api-client/queries";
import { toastError } from "@/lib/stores/toast";
import { joinSettings } from "@/shared/domain/item-parts";

/** Whether a homework's Gradescope questions share one card: with its Moodle twin, and without one. */
export function GradescopeJoining() {
  const t = useTranslations("plugins.joining");
  const qc = useQueryClient();
  const me = useMe();
  const patch = usePatchMe();
  if (!me.data) return <div className="h-24 animate-pulse rounded-tile bg-paper" />;
  const on = joinSettings(me.data.prefs);
  const save = (prefs: { joinMoodleTwins: boolean } | { joinGradescopeQuestions: boolean }) =>
    patch.mutate({ prefs }, { onSuccess: () => invalidatePlanning(qc), onError: () => toastError(t("saveFailed")) });
  return (
    <div className="grid gap-5">
      <Switch label={t("twins")} hint={t("twinsHint")} on={on.twins} busy={patch.isPending} onChange={(v) => save({ joinMoodleTwins: v })} />
      <Switch label={t("questions")} hint={t("questionsHint")} on={on.questions} busy={patch.isPending} onChange={(v) => save({ joinGradescopeQuestions: v })} />
    </div>
  );
}

function Switch({ label, hint, on, busy, onChange }: { label: string; hint: string; on: boolean; busy: boolean; onChange: (on: boolean) => void }) {
  const id = useId();
  return (
    <div className="flex items-start gap-4">
      <div className="min-w-0 flex-1">
        <p id={id} className="font-semibold">
          {label}
        </p>
        <p id={`${id}-hint`} className="text-meta text-muted">
          {hint}
        </p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-labelledby={id}
        aria-describedby={`${id}-hint`}
        disabled={busy}
        onClick={() => onChange(!on)}
        className="mt-0.5 flex h-7 w-12 shrink-0 items-center rounded-pill border-2 border-muted bg-paper px-0.5 outline-none focus-visible:shadow-(--focus-ring) aria-checked:justify-end aria-checked:border-ink aria-checked:bg-ink"
      >
        <span aria-hidden className={`size-5 rounded-pill ${on ? "bg-bg" : "bg-muted"}`} />
      </button>
    </div>
  );
}
