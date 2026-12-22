"use client";
import { ChevronRight, MousePointerClick } from "lucide-react";
import { useTranslations } from "next-intl";
import { Fragment } from "react";

/**
 * The one thing the student has to do on grades.cs: signing in isn't enough, the extension finds
 * the calendar link only on the Auto-update page. Shown before the tab opens and while waiting.
 */
export function GrppPath() {
  const t = useTranslations("onboarding.grpp.path");
  const steps = ["signIn", "settings", "autoUpdate"] as const;
  return (
    <div className="grid gap-3 rounded-tile bg-sky p-4 text-sky-ink">
      <p className="flex items-start gap-2 font-semibold">
        <MousePointerClick className="mt-0.5 size-5 shrink-0" aria-hidden />
        {t("title")}
      </p>
      <ol className="flex flex-wrap items-center gap-1.5">
        {steps.map((s, i) => (
          <Fragment key={s}>
            {i > 0 && (
              <li aria-hidden className="grid place-items-center">
                <ChevronRight className="rtl-flip size-4" />
              </li>
            )}
            <li className={`rounded-pill px-3 py-1 font-semibold ${s === "autoUpdate" ? "bg-ink text-bg" : "bg-surface/70"}`}>{t(s)}</li>
          </Fragment>
        ))}
      </ol>
      <p className="text-meta">{t("then")}</p>
    </div>
  );
}
