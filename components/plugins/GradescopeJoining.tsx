"use client";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Switch } from "@/components/ui/Switch";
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
