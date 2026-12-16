"use client";
import { ArrowLeft, ArrowRight, ZoomIn, ZoomOut } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import Image from "next/image";
import { useState, type ReactNode } from "react";
import type { GuideShot } from "./feed-guides";

export interface GuideStep {
  caption: ReactNode;
  /** Plain text for the screenshot's alt. */
  alt: string;
  shot?: GuideShot | null;
  /** Shown instead of a screenshot (e.g. a drawn example). */
  extra?: ReactNode;
}

/** The frame is 16:10; the screenshot is laid out at the frame's width and moved/scaled inside it. */
const FRAME_RATIO = 10 / 16;

/**
 * Offset (percent of the screenshot's own size) on one axis, so `c` (0–1) sits mid-frame
 * without showing past the edges. `span` = frame extent / screenshot extent on that axis.
 */
function offset(z: number, c: number, span: number): number {
  if (z <= span) return ((span - z) / 2) * 100;
  const t = span / 2 - z * c;
  return Math.min(0, Math.max(span - z, t)) * 100;
}

function Shot({ shot, alt, zoomed }: { shot: GuideShot; alt: string; zoomed: boolean }) {
  const spanY = FRAME_RATIO / (shot.height / shot.width);
  const z = zoomed ? shot.zoom : Math.min(1, spanY);
  const tx = offset(z, shot.focus.x / 100, 1);
  const ty = offset(z, shot.focus.y / 100, spanY);
  return (
    <div
      className="absolute inset-x-0 top-0 origin-top-left transition-transform duration-(--dur-slow) ease-out motion-reduce:transition-none"
      style={{ transform: `translate(${tx}%, ${ty}%) scale(${z})` }}
    >
      <Image src={shot.src} width={shot.width} height={shot.height} alt={alt} sizes="(max-width: 640px) 100vw, 576px" className="block h-auto w-full" />
      {shot.marks.map((m, i) => (
        <span
          key={i}
          aria-hidden
          className="guide-mark absolute"
          style={{ left: `${m.rect.x}%`, top: `${m.rect.y}%`, width: `${m.rect.w}%`, height: `${m.rect.h}%` }}
        >
          {m.n !== undefined && (
            <span
              // Sized in screen pixels: divide by the zoom so the badge doesn't grow with it.
              className="absolute grid place-items-center rounded-pill bg-lilac font-bold leading-none text-surface"
              style={{ fontSize: `${10 / z}px`, width: `${16 / z}px`, height: `${16 / z}px`, top: `${-8 / z}px`, right: `${-8 / z}px` }}
            >
              {m.n}
            </span>
          )}
        </span>
      ))}
    </div>
  );
}

/** A step-by-step "where to click" guide: one screenshot at a time, zoomed onto the spot to click. */
export function ScreenshotGuide({ steps }: { steps: GuideStep[] }) {
  const t = useTranslations("onboarding.guide");
  const rtl = useLocale() === "he";
  const [i, setI] = useState(0);
  const [zoomed, setZoomed] = useState(true);
  const step = steps[i]!;
  const go = (n: number) => {
    setI(Math.min(steps.length - 1, Math.max(0, n)));
    setZoomed(true);
  };

  return (
    <section
      aria-roledescription="carousel"
      aria-label={t("label")}
      className="rounded-tile bg-paper p-3"
      onKeyDown={(e) => {
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
        const forward = (e.key === "ArrowRight") !== rtl;
        go(i + (forward ? 1 : -1));
      }}
    >
      <div className="flex items-start gap-3 p-1" aria-live="polite">
        <span className="grid size-6 shrink-0 place-items-center rounded-pill bg-ink text-meta font-bold text-bg">{i + 1}</span>
        <p className="flex-1">{step.caption}</p>
      </div>

      {step.shot ? (
        <div className="relative mt-3">
          <button
            type="button"
            onClick={() => setZoomed((z) => !z)}
            aria-label={zoomed ? t("zoomOut") : t("zoomIn")}
            className="relative block aspect-[16/10] w-full cursor-zoom-in overflow-hidden rounded-tile bg-surface aria-pressed:cursor-zoom-out"
            aria-pressed={zoomed}
            dir="ltr"
          >
            <Shot shot={step.shot} alt={step.alt} zoomed={zoomed} />
          </button>
          <span className="pointer-events-none absolute bottom-2 end-2 flex items-center gap-1 rounded-pill bg-ink/80 px-2 py-1 text-meta text-bg">
            {zoomed ? <ZoomOut className="size-3.5" aria-hidden /> : <ZoomIn className="size-3.5" aria-hidden />}
            {zoomed ? t("zoomOut") : t("zoomIn")}
          </span>
        </div>
      ) : (
        step.extra && <div className="mt-3">{step.extra}</div>
      )}

      <div className="mt-3 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => go(i - 1)}
          disabled={i === 0}
          className="flex h-9 items-center gap-1 rounded-pill px-3 text-meta font-semibold text-muted hover:bg-surface hover:text-ink disabled:invisible"
        >
          <ArrowLeft className="rtl-flip size-4" aria-hidden />
          {t("prev")}
        </button>
        <ol className="flex items-center gap-1.5" aria-label={t("stepOf", { current: i + 1, total: steps.length })}>
          {steps.map((_, n) => (
            <li key={n}>
              <button
                type="button"
                onClick={() => go(n)}
                aria-label={t("stepOf", { current: n + 1, total: steps.length })}
                aria-current={n === i ? "step" : undefined}
                className={`block h-2 rounded-pill transition-all ${n === i ? "w-5 bg-ink" : "w-2 bg-line hover:bg-subtle"}`}
              />
            </li>
          ))}
        </ol>
        <button
          type="button"
          onClick={() => go(i + 1)}
          disabled={i === steps.length - 1}
          className="flex h-9 items-center gap-1 rounded-pill bg-ink px-3 text-meta font-semibold text-bg hover:opacity-90 disabled:invisible"
        >
          {t("next")}
          <ArrowRight className="rtl-flip size-4" aria-hidden />
        </button>
      </div>
    </section>
  );
}
