"use client";
import { Check, Loader2, Minus } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

export type TaskState = "pending" | "active" | "done" | "failed" | "skipped";

/** A checklist of steps that run one after another: one row style, a status icon each, a line between them. */
export function TaskList({ children }: { children: ReactNode }) {
  return <ol className="grid list-none">{children}</ol>;
}

/**
 * One step. `status` is a single muted line under the title; `details` (the active or failed
 * step's controls) sit in a paper box under it; `extra` is a small inline action.
 */
export function TaskRow({
  state,
  title,
  status,
  extra,
  details,
  last = false,
}: {
  state: TaskState;
  title: string;
  status?: ReactNode;
  extra?: ReactNode;
  details?: ReactNode;
  last?: boolean;
}) {
  const t = useTranslations("onboarding.extension.state");
  return (
    <li className="flex gap-3" aria-current={state === "active" ? "step" : undefined}>
      <div className="flex flex-col items-center">
        <StatusIcon state={state} />
        {!last && <span aria-hidden className={`my-1 w-0.5 flex-1 rounded-pill ${state === "done" ? "bg-pickle/40" : "bg-line"}`} />}
      </div>
      <div className={`min-w-0 flex-1 ${last ? "" : "pb-5"}`}>
        <p className={`font-semibold leading-6 ${state === "done" || state === "skipped" ? "text-muted" : ""}`}>
          {title}
          <span className="sr-only"> ({t(state)})</span>
        </p>
        {status && <div className={`text-meta ${state === "failed" ? "text-overdue-ink" : "text-muted"}`}>{status}</div>}
        {extra && <div className="mt-1">{extra}</div>}
        {details && <div className="mt-3 rounded-tile bg-paper p-4">{details}</div>}
      </div>
    </li>
  );
}

function StatusIcon({ state }: { state: TaskState }) {
  const base = "grid size-6 shrink-0 place-items-center rounded-pill";
  switch (state) {
    case "done":
      return (
        <span aria-hidden className={`${base} bg-pickle text-bg`}>
          <Check className="size-3.5" strokeWidth={3} />
        </span>
      );
    case "active":
      return (
        <span aria-hidden className={`${base} border-2 border-accent text-accent`}>
          <Loader2 className="size-3.5 animate-spin" strokeWidth={3} />
        </span>
      );
    case "failed":
      return (
        <span aria-hidden className={`${base} bg-overdue-tint text-meta font-black text-overdue-ink`}>
          !
        </span>
      );
    case "skipped":
      return (
        <span aria-hidden className={`${base} border-2 border-dashed border-(--line-dash) text-muted`}>
          <Minus className="size-3" strokeWidth={3} />
        </span>
      );
    default:
      return <span aria-hidden className={`${base} border-2 border-(--line-dash)`} />;
  }
}
