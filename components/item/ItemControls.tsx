"use client";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { STATUS_VARS } from "@/components/ui/StatusPill";
import type { ItemKind } from "@/lib/api-client/queries";
import { toastError } from "@/lib/stores/toast";
import type { ItemDetail, PatchState, StateResult } from "@/shared/contracts/planning";
import { STATUSES, STATUS_SHORTCUT, type Status } from "@/shared/domain/status";
import { useSendState } from "./use-send-state";

/** Status segmented control, progress slider and personal estimate, with the coupling rules' feedback. */
export function ItemControls({ item }: { item: ItemDetail }) {
  const t = useTranslations("item");
  const ts = useTranslations("status");
  const locale = useLocale();
  const kind: ItemKind = item.kind;
  const patch = useSendState(kind, item.id, item.version);
  const [progress, setProgress] = useState<number | null>(null);
  const [estimate, setEstimate] = useState<string | null>(null);
  const [suggestion, setSuggestion] = useState<StateResult["suggestions"][number] | null>(null);

  const send = async (body: PatchState) => {
    setSuggestion(null);
    const res = await patch.send(body);
    if (!res) return;
    setSuggestion(res.suggestions[0] ?? null);
    setProgress(null);
  };

  const shownProgress = progress ?? item.progress;
  // WebWork sets synced by the extension: progress and status come from WebWork only.
  const synced = item.progressSynced;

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
              disabled={patch.isPending || item.removed || synced}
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
        {synced ? (
          <>
            <div id={`progress-${item.id}`} role="progressbar" aria-label={t("progress")} aria-valuemin={0} aria-valuemax={100} aria-valuenow={item.progress} dir="ltr" className="mt-2 h-1.5 w-full overflow-hidden rounded-pill bg-line">
              <div className="h-full rounded-pill bg-ink" style={{ inlineSize: `${item.progress}%` }} />
            </div>
            <p className="mt-1.5 text-meta text-muted">
              {t("syncedFromWebwork")}
              {item.successRate !== null && <> · {t("successRate", { pct: item.successRate })}</>}
            </p>
          </>
        ) : (
          <input
            id={`progress-${item.id}`}
            type="range"
            dir="ltr"
            min={0}
            max={100}
            step={5}
            value={shownProgress}
            disabled={item.removed}
            onChange={(e) => setProgress(Number(e.target.value))}
            onPointerUp={() => progress !== null && progress !== item.progress && send({ progress })}
            onKeyUp={(e) => ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown"].includes(e.key) && progress !== null && send({ progress })}
            style={{ "--pct": `${shownProgress}%` } as React.CSSProperties}
            className="cfpp-range mt-2 w-full"
          />
        )}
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
