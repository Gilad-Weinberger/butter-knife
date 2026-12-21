"use client";
import { ArrowLeft } from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import type { ReactNode } from "react";
import { prevStep, progressOf, type OnboardingStepId } from "./steps";
import { useOnboardingFlow } from "./use-path";

/** One wizard card: progress dots, title, body, and a footer with back / skip / continue. */
export function OnboardingFrame({
  step,
  title,
  subtitle,
  children,
  footer,
  wide = false,
}: {
  step: OnboardingStepId;
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
  /** A wider card, for grids (the courses step). */
  wide?: boolean;
}) {
  const t = useTranslations("onboarding");
  const { path, needs } = useOnboardingFlow();
  const { index, total, list } = progressOf(step, path, needs);
  const back = prevStep(step, path, needs);
  return (
    <section aria-labelledby="ob-title" className={`mx-auto my-6 w-full ${wide ? "max-w-2xl" : "max-w-xl"} self-start rounded-card bg-surface p-6 shadow-md sm:p-8`}>
      <div className="flex items-center gap-3">
        {back && step !== "done" ? (
          <Link href={`/app/onboarding/${back}`} className="grid size-9 place-items-center rounded-pill bg-paper" aria-label={t("back")}>
            <ArrowLeft className="rtl-flip size-4" aria-hidden />
          </Link>
        ) : (
          <span className="size-9" />
        )}
        <ol className="flex flex-1 justify-center gap-1.5" aria-label={t("progress", { current: index + 1, total })}>
          {list.map((s, i) => (
            <li
              key={s}
              aria-current={i === index ? "step" : undefined}
              className={`h-1.5 rounded-pill transition-all ${i === index ? "w-6 bg-ink" : i < index ? "w-1.5 bg-ink" : "w-1.5 bg-line"}`}
            />
          ))}
        </ol>
        <span className="size-9" />
      </div>
      <h1 id="ob-title" className="mt-6 font-display text-display font-black">
        {title}
      </h1>
      {subtitle && <p className="mt-2 text-muted">{subtitle}</p>}
      <div className="mt-6">{children}</div>
      {footer && <div className="mt-8 flex flex-wrap items-center justify-end gap-2">{footer}</div>}
    </section>
  );
}
