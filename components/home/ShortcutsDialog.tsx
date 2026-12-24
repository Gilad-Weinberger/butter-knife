"use client";
import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";

const KEYS: Array<[string, string]> = [
  ["Enter", "open"],
  ["Shift+Enter", "schedule"],
  ["1–5", "status"],
  ["D / W / M / A", "views"],
  ["T", "today"],
  ["← →", "move"],
  ["[", "sidebar"],
  ["/", "search"],
  ["⌘K / Ctrl+K", "searchAll"],
  ["⌘Z / Ctrl+Z", "undo"],
  ["⌘↵ / Ctrl+Enter", "fullPage"],
  ["Esc", "close"],
  ["?", "help"],
];

export function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  const t = useTranslations("shortcuts");
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-ink/20 p-4" onClick={onClose}>
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="sc-title" className="w-full max-w-md rounded-card bg-surface p-6 shadow-lg outline-none" onClick={(e) => e.stopPropagation()}>
        <h2 id="sc-title" className="font-display text-title font-black">
          {t("title")}
        </h2>
        <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-body">
          {KEYS.map(([k, label]) => (
            <div key={k} className="contents">
              <dt>
                <kbd dir="ltr" className="rounded-[6px] bg-paper px-1.5 py-0.5 font-mono text-meta">
                  {k}
                </kbd>
              </dt>
              <dd className="text-muted">{t(label)}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
