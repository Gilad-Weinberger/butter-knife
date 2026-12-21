"use client";
import { EyeOff } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import type { Status } from "@/shared/domain/status";

const ICON: Record<Status, ReactNode> = {
  not_started: "○",
  stuck: "⚠",
  in_progress: "◐",
  final_touches: "✦",
  submitted: "✓",
  // Hidden from the calendar and the counts: an eye, struck through.
  ignored: <EyeOff className="inline size-3 align-[-0.125em]" />,
};

export const STATUS_VARS: Record<Status, string> = {
  not_started: "bg-(--status-not-started-bg) text-(--status-not-started-ink)",
  stuck: "bg-(--status-stuck-bg) text-(--status-stuck-ink)",
  in_progress: "bg-(--status-progress-bg) text-(--status-progress-ink)",
  final_touches: "bg-(--status-final-bg) text-(--status-final-ink)",
  submitted: "bg-(--status-submitted-bg) text-(--status-submitted-ink)",
  ignored: "bg-(--status-ignored-bg) text-(--status-ignored-ink)",
};

/** Status is always a dot/icon plus a label, never color alone (PRD §6.3, §6.7). */
export function StatusPill({ status, compact = false }: { status: Status; compact?: boolean }) {
  const t = useTranslations("status");
  return (
    <span className={`inline-flex items-center gap-1 rounded-pill px-2 py-0.5 text-meta font-semibold whitespace-nowrap ${STATUS_VARS[status]}`}>
      <span aria-hidden>{ICON[status]}</span>
      <span className={compact ? "sr-only" : undefined}>{t(status)}</span>
    </span>
  );
}
