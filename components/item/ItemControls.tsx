"use client";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { STATUS_VARS } from "@/components/ui/StatusPill";
import { usePatchState, type ItemKind } from "@/lib/api-client/queries";
import { ApiError } from "@/lib/api-client/fetcher";
import { toast, toastError } from "@/lib/stores/toast";
import type { ItemDetail, StateResult } from "@/shared/contracts/planning";
import { STATUSES, STATUS_SHORTCUT, type Status } from "@/shared/domain/status";

/** Status segmented control, progress slider and personal estimate, with the coupling rules' feedback. */
export function ItemControls({ item }: { item: ItemDetail }) {
  const t = useTranslations("item");
  const ts = useTranslations("status");
  const locale = useLocale();
  const kind: ItemKind = item.kind;
  const patch = usePatchState(kind, item.id);
  const [progress, setProgress] = useState<number | null>(null);
  const [estimate, setEstimate] = useState<string | null>(null);
  const [suggestion, setSuggestion] = useState<StateResult["suggestions"][number] | null>(null);

  const send = async (body: Parameters<typeof patch.mutateAsync>[0]["patch"]) => {
    setSuggestion(null);
    try {
      const res = await patch.mutateAsync({ patch: body, version: item.version });
      if (res.coupled.includes("status")) toast(t("coupledStatus", { status: ts(res.status) }));
      if (res.coupled.includes("progress")) toast(t("coupledProgress"));
      setSuggestion(res.suggestions[0] ?? null);
      setProgress(null);
    } catch (e) {
      toastError(e instanceof ApiError && e.code === "version_conflict" ? t("conflict") : t("saveFailed"));
    }
  };

  const shownProgress = progress ?? item.progress;

  return (
    <div className="grid gap-4">
      <fieldset>
        <legend className="text-meta font-semibold text-muted">{t("status")}</legend>
        <div role="radiogroup" aria-label={t("status")} className="mt-1.5 flex flex-wrap gap-1.5">
          {STATUSES.map((s: Status) => (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={item.status === s}
              aria-keyshortcuts={String(STATUS_SHORTCUT[s])}
              disabled={patch.isPending || item.removed}
              onClick={() => item.status !== s && send({ status: s })}
              className={`rounded-pill px-3 py-1.5 text-meta font-semibold transition-shadow ${item.status === s ? `${STATUS_VARS[s]} shadow-[inset_0_0_0_2px_currentColor]` : "bg-paper text-muted hover:text-ink"}`}
            >
              {ts(s)}
            </button>
          ))}
        </div>
      </fieldset>

      <div>
        <label htmlFor={`progress-${item.id}`} className="flex items-center justify-between text-meta font-semibold text-muted">
          <span>{t("progress")}</span>
          <span className="font-mono text-ink">{shownProgress}%</span>
        </label>
        <input
          id={`progress-${item.id}`}
          type="range"
          min={0}
          max={100}
          step={5}
          value={shownProgress}
          disabled={item.removed}
          onChange={(e) => setProgress(Number(e.target.value))}
          onPointerUp={() => progress !== null && progress !== item.progress && send({ progress })}
          onKeyUp={(e) => ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown"].includes(e.key) && progress !== null && send({ progress })}
          className="mt-1 w-full accent-(--ink)"
        />
      </div>

      {suggestion && (
        <div className="flex items-center gap-2 rounded-tile bg-accent-soft p-3 text-meta text-accent-ink">
          <span className="flex-1">{suggestion.field === "progress" ? t("suggestProgress", { value: suggestion.value }) : t("suggestFinal")}</span>
          <button type="button" className="rounded-pill bg-ink px-3 py-1 font-semibold text-bg" onClick={() => send(suggestion.field === "progress" ? { progress: Number(suggestion.value) } : { status: suggestion.value as Status })}>
            {t("apply")}
          </button>
          <button type="button" className="text-muted" onClick={() => setSuggestion(null)}>
            {t("dismiss")}
          </button>
        </div>
      )}

      <div>
        <label htmlFor={`est-${item.id}`} className="text-meta font-semibold text-muted">
          {t("estimate")}
        </label>
        <div className="mt-1 flex items-center gap-2">
          <input
            id={`est-${item.id}`}
            type="number"
            min={0.5}
            max={100}
            step={0.5}
            inputMode="decimal"
            value={estimate ?? (item.estimateHours ?? "")}
            placeholder={t("estimatePlaceholder")}
            onChange={(e) => setEstimate(e.target.value)}
            onBlur={() => {
              if (estimate === null) return;
              const v = estimate.trim() === "" ? null : Number(estimate);
              if (v !== null && (!Number.isFinite(v) || v < 0.5 || v > 100)) return toastError(t("estimateRange"));
              void send({ estimateHours: v });
              setEstimate(null);
            }}
            className="h-9 w-28 rounded-input bg-paper px-3 font-mono outline-none placeholder:font-sans placeholder:text-meta focus:shadow-(--focus-ring)"
          />
          <span className="text-meta text-muted">{t("hours")}</span>
          <span className="ms-auto text-meta text-muted">{t("plannedSoFar", { planned: new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(item.plannedMinutes / 60) })}</span>
        </div>
      </div>
    </div>
  );
}
