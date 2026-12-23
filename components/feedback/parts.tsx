"use client";
import { Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { ApiError } from "@/lib/api-client/fetcher";
import type { FeatureStatus } from "@/shared/contracts/feedback";

const TAG = {
  pending: "bg-(--status-not-started-bg) text-(--status-not-started-ink)",
  hidden: "bg-(--status-ignored-bg) text-(--status-ignored-ink)",
};
type Unpublished = keyof typeof TAG;
type Published = Exclude<FeatureStatus, Unpublished>;
export const isUnpublished = (s: FeatureStatus): s is Unpublished => s in TAG;

const DOT: Record<Published, string> = {
  open: "bg-dot-open",
  planned: "bg-dot-planned",
  in_progress: "bg-dot-progress",
  done: "bg-dot-done",
  declined: "bg-dot-declined",
};

/** A published request's status as a color. Always say the status in text too: color alone isn't enough. */
export function StatusDot({ status, className = "" }: { status: Published; className?: string }) {
  const t = useTranslations("feedback.status");
  return <span aria-hidden data-status={status} title={t(status)} className={`size-2.5 shrink-0 rounded-full ${DOT[status]} ${className}`} />;
}

/** Why only its writer sees a request. */
export function StatusTag({ status }: { status: Unpublished }) {
  const t = useTranslations("feedback.status");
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

/** A round bin button that asks in a popup before it deletes. Cancel comes first, so it gets the focus. */
export function DeleteButton({ label, subject, confirm, note, busy, onConfirm }: { label: string; subject: string; confirm: string; note?: string; busy: boolean; onConfirm: () => void }) {
  const t = useTranslations("feedback");
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  return (
    <>
      <button
        type="button"
        aria-label={label}
        title={label}
        aria-haspopup="dialog"
        disabled={busy}
        onClick={() => dialog.current?.showModal()}
        className="grid size-9 shrink-0 place-items-center rounded-full border border-current bg-overdue-tint text-overdue-ink transition-opacity duration-(--dur-fast) hover:opacity-80 disabled:opacity-50"
      >
        <Trash2 aria-hidden className="size-4" />
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-text`}
        onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}
        className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-card bg-surface p-0 text-body text-ink shadow-lg backdrop:bg-black/30"
      >
        <div className="grid gap-4 p-6">
          <h2 id={`${id}-title`} className="font-display text-title font-black">
            {label}
          </h2>
          <div id={`${id}-text`} className="grid gap-1">
            <p dir="auto" className="text-start font-semibold break-words">
              {subject}
            </p>
            {note && <p className="text-muted">{note}</p>}
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="secondary" onClick={() => dialog.current?.close()}>
              {t("cancel")}
            </Button>
            <Button
              variant="danger"
              disabled={busy}
              onClick={() => {
                dialog.current?.close();
                onConfirm();
              }}
            >
              {confirm}
            </Button>
          </div>
        </div>
      </dialog>
    </>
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
