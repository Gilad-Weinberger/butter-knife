"use client";
import { useId } from "react";

/** An on/off setting with a label and a hint. */
export function Switch({ label, hint, on, busy, onChange }: { label: string; hint: string; on: boolean; busy: boolean; onChange: (on: boolean) => void }) {
  const id = useId();
  return (
    <div className="flex items-start gap-4">
      <div className="min-w-0 flex-1">
        <p id={id} className="font-semibold">
          {label}
        </p>
        <p id={`${id}-hint`} className="text-meta text-muted">
          {hint}
        </p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-labelledby={id}
        aria-describedby={`${id}-hint`}
        disabled={busy}
        onClick={() => onChange(!on)}
        className="mt-0.5 flex h-7 w-12 shrink-0 items-center rounded-pill border-2 border-muted bg-paper px-0.5 outline-none focus-visible:shadow-(--focus-ring) aria-checked:justify-end aria-checked:border-ink aria-checked:bg-ink"
      >
        <span aria-hidden className={`size-5 rounded-pill ${on ? "bg-bg" : "bg-muted"}`} />
      </button>
    </div>
  );
}
