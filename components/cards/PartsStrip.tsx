"use client";
import { Check, ChevronDown, Circle, ExternalLink } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import type { ItemPart } from "@/shared/contracts/planning";

const HOME = "https://www.gradescope.com/account";
/** With more parts than this a segment has room for its number only. */
const LABELLED_MAX = 6;

/**
 * A homework handed in as several Gradescope assignments: one continuous strip with a segment
 * per question, filled once submitted. The chevron swaps it for a row per question.
 */
export function PartsStrip({ parts, noDrag }: { parts: readonly ItemPart[]; noDrag: (el: HTMLElement | null) => (() => void) | undefined }) {
  const t = useTranslations("card");
  const [open, setOpen] = useState(false);
  const id = useId();
  const state = (p: ItemPart) => t(p.submitted ? "partSubmitted" : "partOpen");
  const link = { target: "_blank", rel: "noopener noreferrer", draggable: false } as const;
  return (
    <div
      ref={noDrag}
      data-no-drag
      // Keep the card's own shortcuts (Enter, 1–5) out of the strip; global ones like Ctrl+Z still work.
      onKeyDown={(e) => (e.key === "Enter" || /^[1-5]$/.test(e.key)) && e.stopPropagation()}
      // Above the card-wide title button (::after).
      className="relative z-10 mt-2 flex items-start gap-1"
    >
      {open ? (
        <ul id={id} className="grid min-w-0 flex-1 gap-0.5">
          {parts.map((p) => (
            <li key={p.id}>
              <a
                {...link}
                href={p.url ?? HOME}
                className="flex items-center gap-2 rounded-[6px] bg-paper px-2 py-1.5 text-meta outline-none hover:underline focus-visible:shadow-(--focus-ring)"
              >
                {p.submitted ? <Check aria-hidden className="size-4 shrink-0 text-pickle" /> : <Circle aria-hidden className="size-4 shrink-0 text-subtle" />}
                <span className="min-w-0 flex-1 truncate" dir="auto">
                  {p.title}
                </span>
                <span className="sr-only">{state(p)}</span>
                <ExternalLink aria-hidden className="size-3.5 shrink-0 text-muted" />
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <ul id={id} className="flex min-w-0 flex-1 flex-wrap gap-px overflow-hidden rounded-[8px] border border-(--c-bar)/40 bg-(--c-bar)/40">
          {parts.map((p, i) => {
            const n = p.label ?? String(i + 1);
            return (
              <li key={p.id} className="flex min-w-8 flex-1">
                <a
                  {...link}
                  href={p.url ?? HOME}
                  aria-label={`${p.title}, ${state(p)}`}
                  title={`${p.title} · ${state(p)}`}
                  className={`flex h-7 w-full items-center justify-center gap-0.5 px-1 text-[0.6875rem] font-semibold whitespace-nowrap outline-none hover:underline focus-visible:shadow-[inset_0_0_0_2px_currentColor] ${p.submitted ? "course-tint" : "bg-surface text-muted hover:text-ink"}`}
                >
                  {p.label && parts.length <= LABELLED_MAX ? t("partShort", { n }) : n}
                  {p.submitted && <Check aria-hidden className="size-3 shrink-0" />}
                </a>
              </li>
            );
          })}
        </ul>
      )}
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        aria-label={t("partsList")}
        title={t("partsList")}
        onClick={() => setOpen((o) => !o)}
        className="grid size-7 shrink-0 place-items-center rounded-pill text-muted outline-none hover:bg-paper hover:text-ink focus-visible:shadow-(--focus-ring)"
      >
        <ChevronDown aria-hidden className={`size-4 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
    </div>
  );
}
