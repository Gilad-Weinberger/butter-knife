"use client";
import { useTranslations } from "next-intl";
import { useState, type ReactNode } from "react";
import { ApiError } from "@/lib/api-client/fetcher";
import type { FeatureStatus } from "@/shared/contracts/feedback";

const TAG: Record<Exclude<FeatureStatus, "open">, string> = {
  pending: "bg-(--status-not-started-bg) text-(--status-not-started-ink)",
  planned: "bg-sky text-sky-ink",
  in_progress: "bg-accent-soft text-accent-ink",
  done: "bg-(--status-final-bg) text-(--status-final-ink)",
  declined: "bg-(--status-ignored-bg) text-(--status-ignored-ink)",
  hidden: "bg-(--status-ignored-bg) text-(--status-ignored-ink)",
};

/** Nothing for a plain open request: a tag on every card says nothing. */
export function StatusTag({ status }: { status: FeatureStatus }) {
  const t = useTranslations("feedback.status");
  if (status === "open") return null;
  return <span className={`rounded-pill px-2 py-0.5 text-meta font-semibold whitespace-nowrap ${TAG[status]}`}>{t(status)}</span>;
}

/** Asks once more before it acts. */
export function ConfirmButton({ label, confirm, note, danger = false, busy = false, onConfirm }: { label: string; confirm: string; note?: string; danger?: boolean; busy?: boolean; onConfirm: () => void }) {
  const t = useTranslations("feedback");
  const [asking, setAsking] = useState(false);
  const tone = danger ? "bg-overdue-tint text-overdue-ink" : "bg-ink text-bg";
  if (!asking) {
    return (
      <button type="button" onClick={() => setAsking(true)} className={`inline-flex h-9 items-center rounded-pill px-3 text-meta font-semibold ${danger ? "text-overdue-ink hover:bg-overdue-tint" : tone}`}>
        {label}
      </button>
    );
  }
  return (
    <div role="group" aria-label={label} className="grid gap-2">
      {note && <p className="text-meta text-muted">{note}</p>}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          autoFocus
          disabled={busy}
          onClick={() => {
            setAsking(false);
            onConfirm();
          }}
          className={`h-9 rounded-pill px-4 text-meta font-semibold disabled:opacity-50 ${tone}`}
        >
          {confirm}
        </button>
        <button type="button" onClick={() => setAsking(false)} className="h-9 rounded-pill px-3 text-meta text-muted hover:bg-paper">
          {t("cancel")}
        </button>
      </div>
    </div>
  );
}

/** Loading, failed or empty; otherwise the content. */
export function ListState({ loading, failed, onRetry, empty, children }: { loading: boolean; failed: boolean; onRetry: () => void; empty: string | null; children: ReactNode }) {
  const t = useTranslations("common");
  if (loading) {
    return (
      <div role="status" className="grid gap-3">
        <span className="sr-only">{t("loading")}</span>
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-24 animate-pulse rounded-card bg-surface" />
        ))}
      </div>
    );
  }
  if (failed) {
    return (
      <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-card bg-surface p-5 shadow-sm">
        <p className="text-muted">{t("error")}</p>
        <button type="button" onClick={onRetry} className="font-semibold underline">
          {t("retry")}
        </button>
      </div>
    );
  }
  if (empty !== null) return <p className="rounded-card bg-surface p-8 text-center text-muted shadow-sm">{empty}</p>;
  return children;
}

/** Pills to pick one of a few. */
export function Chips<T extends string>({ label, value, options, onSelect }: { label: string; value: T; options: readonly { id: T; label: string }[]; onSelect: (v: T) => void }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button key={o.id} type="button" aria-pressed={value === o.id} onClick={() => onSelect(o.id)} className="rounded-pill bg-surface px-4 py-1.5 text-meta font-semibold shadow-sm aria-pressed:bg-ink aria-pressed:text-bg">
          {o.label}
        </button>
      ))}
    </div>
  );
}

export const FIELD = "w-full rounded-input bg-paper px-3 py-2 text-body outline-none placeholder:text-muted focus-visible:shadow-(--focus-ring)";

/** The message for a failed action. */
export function useErrorText() {
  const t = useTranslations();
  return (e: unknown) => (e instanceof ApiError && e.status === 429 ? t("feedback.tooMany") : t("common.error"));
}
