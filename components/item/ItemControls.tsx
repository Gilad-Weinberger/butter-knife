"use client";
import { Eye, EyeOff, Target } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { STATUS_VARS } from "@/components/ui/StatusPill";
import { toastError } from "@/lib/stores/toast";
import type { ItemDetail } from "@/shared/contracts/planning";
import { IGNORED, STATUS_SHORTCUT, WORK_STATUSES, statusForProgress, type WorkStatus } from "@/shared/domain/status";
import { useSendState } from "./use-send-state";

/** The status pills, plus ignore / restore. WebWork sets synced by the extension take their status from WebWork. */
export function StatusControl({ item }: { item: ItemDetail }) {
  const t = useTranslations("item");
  const ts = useTranslations("status");
  const patch = useSendState(item.kind, item.id, item.version);
  const synced = item.progressSynced;
  const ignored = item.status === IGNORED;

  return (
    <div className="min-w-0">
      <div className="flex items-start gap-2">
        <div role="radiogroup" aria-label={t("status")} className="flex flex-1 flex-wrap gap-1.5">
          {WORK_STATUSES.map((s: WorkStatus) => (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={item.status === s}
              aria-keyshortcuts={String(STATUS_SHORTCUT[s])}
              disabled={patch.isPending || item.removed || synced}
              onClick={() => item.status !== s && void patch.send({ status: s })}
              className={`rounded-pill px-3 py-1 text-meta font-semibold transition-shadow disabled:cursor-default ${
                item.status === s ? `${STATUS_VARS[s]} shadow-[inset_0_0_0_2px_currentColor]` : "bg-paper text-muted enabled:hover:text-ink"
              } ${synced && item.status !== s ? "opacity-50" : ""}`}
            >
              {ts(s)}
            </button>
          ))}
        </div>
        {/* Ignore: not relevant to me. Allowed on synced WebWork sets too. Restore goes back to the status the stored progress implies. */}
        <button
          type="button"
          aria-pressed={ignored}
          disabled={patch.isPending || item.removed}
          onClick={() => void patch.send({ status: ignored ? statusForProgress(item.progress, "in_progress") : IGNORED })}
          title={ignored ? t("restore") : t("ignore")}
          aria-label={ignored ? t("restore") : t("ignore")}
          className="grid size-7 shrink-0 place-items-center rounded-pill text-muted hover:bg-paper hover:text-ink focus-visible:shadow-(--focus-ring) focus-visible:outline-none aria-pressed:bg-(--status-ignored-bg) aria-pressed:text-(--status-ignored-ink)"
        >
          {ignored ? <Eye className="size-4" aria-hidden /> : <EyeOff className="size-4" aria-hidden />}
        </button>
      </div>
      {ignored && <p className="mt-1.5 text-meta text-muted">{t("ignoredHint")}</p>}
      {synced && (
        <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-meta text-muted">
          <span>{t("syncedFromWebwork")}</span>
          {item.successRate !== null && (
            <span className="inline-flex items-center gap-1 rounded-pill bg-paper px-2 py-0.5 font-semibold text-ink">
              <Target aria-hidden className="size-3" />
              {t("successRate", { pct: item.successRate })}
            </span>
          )}
        </p>
      )}
    </div>
  );
}

/** Personal estimate in hours, next to how much is already planned. */
export function EstimateControl({ item }: { item: ItemDetail }) {
  const t = useTranslations("item");
  const locale = useLocale();
  const patch = useSendState(item.kind, item.id, item.version);
  const [estimate, setEstimate] = useState<string | null>(null);
  const planned = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(item.plannedMinutes / 60);

  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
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
          void patch.send({ estimateHours: v });
          setEstimate(null);
        }}
        className="h-8 w-20 rounded-input bg-paper px-2.5 font-mono text-meta outline-none placeholder:font-sans focus:shadow-(--focus-ring)"
      />
      <span className="text-meta text-muted">{t("hours")}</span>
      <span aria-hidden className="text-meta text-subtle">
        ·
      </span>
      <span className="text-meta text-muted">{t("plannedSoFar", { planned })}</span>
    </div>
  );
}
