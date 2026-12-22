"use client";
import { Check, Circle, ExternalLink } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import type { Item } from "@/shared/contracts/planning";

/**
 * The link button of a homework handed in as several Gradescope assignments (often one per
 * question): each one's page, submitted or not, then the Moodle page.
 */
export function PartsMenu({ item, noDrag, buttonClass }: { item: Item; noDrag: (el: HTMLElement | null) => (() => void) | undefined; buttonClass: string }) {
  const t = useTranslations("card");
  const ti = useTranslations("item");
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    // Capture phase: card controls stop propagation, and another card's click must still close this one.
    const onDown = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("pointerdown", onDown, true);
    return () => document.removeEventListener("pointerdown", onDown, true);
  }, [open]);
  const label = ti("openSource", { site: ti("source.gradescope") });
  const row = "flex w-full items-center gap-2 rounded-[6px] px-2 py-1.5 text-meta hover:bg-paper focus-visible:bg-paper focus-visible:outline-none";
  return (
    <div
      ref={(el) => {
        ref.current = el;
        return noDrag(el);
      }}
      data-no-drag
      onKeyDown={(e) => {
        e.stopPropagation(); // keep the card's shortcuts out of the menu
        if (e.key !== "Escape") return;
        setOpen(false);
        button.current?.focus();
      }}
      className={`relative ${open ? "z-40" : "z-10"}`}
    >
      <button ref={button} type="button" aria-expanded={open} aria-label={label} title={label} onClick={() => setOpen((o) => !o)} className={`${buttonClass} ${open ? "opacity-100!" : ""}`}>
        <ExternalLink className="size-4" />
      </button>
      {open && (
        <ul aria-label={label} className="absolute end-0 top-full z-30 mt-1 grid w-60 gap-0.5 rounded-tile border border-line bg-surface p-1 shadow-md">
          {item.parts.map((p) => (
            <li key={p.id}>
              <a href={p.url ?? "https://www.gradescope.com/account"} target="_blank" rel="noopener noreferrer" draggable={false} onClick={() => setOpen(false)} className={row}>
                {p.submitted ? <Check aria-hidden className="size-4 shrink-0 text-pickle" /> : <Circle aria-hidden className="size-4 shrink-0 text-subtle" />}
                <span className="min-w-0 flex-1 truncate" dir="auto">
                  {p.title}
                </span>
                <span className="sr-only">{t(p.submitted ? "partSubmitted" : "partOpen")}</span>
              </a>
            </li>
          ))}
          {item.url && (
            <li className="border-t border-line pt-0.5">
              <a href={item.url} target="_blank" rel="noopener noreferrer" draggable={false} onClick={() => setOpen(false)} className={`${row} text-muted`}>
                <ExternalLink aria-hidden className="size-4 shrink-0" />
                {ti("openSource", { site: ti("source.moodle") })}
              </a>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
