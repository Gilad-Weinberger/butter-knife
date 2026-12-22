"use client";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import type { FeedPreview } from "@/shared/contracts/feeds";

/** "Found N assignments in M courses", before the link is saved. */
export function PreviewBox({ preview, events = false, children }: { preview: FeedPreview; events?: boolean; children?: ReactNode }) {
  const t = useTranslations("onboarding");
  return (
    <div className="mt-4 rounded-tile bg-sky p-4 text-sky-ink" role="status">
      <p className="font-semibold">
        {events
          ? t("foundEvents", { count: preview.events, courses: preview.courses.length })
          : t("foundAssignments", { count: preview.assignments, courses: preview.courses.length })}
      </p>
      {preview.courses.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-1.5">
          {preview.courses.map((c) => (
            <li key={`${c.number}-${c.name}`} className="rounded-pill bg-surface/70 px-2.5 py-1 text-meta">
              {c.number && (
                <span dir="ltr" className="font-mono">
                  {c.number}{" "}
                </span>
              )}
              {c.name}
            </li>
          ))}
        </ul>
      )}
      {children}
    </div>
  );
}

export function FormError({ children }: { children: string | null }) {
  if (!children) return null;
  return (
    <p role="alert" className="mt-4 rounded-tile bg-overdue-tint p-3 text-overdue-ink">
      {children}
    </p>
  );
}
