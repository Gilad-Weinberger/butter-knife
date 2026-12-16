"use client";
import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { useToasts } from "@/lib/stores/toast";

/** Bottom toasts with Undo (6 s) and ⌘Z / Ctrl+Z. Also the polite live region for announcements. */
export function Toaster() {
  const t = useTranslations("common");
  const { toasts, dismiss, undoLast } = useToasts();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest("input, textarea, [contenteditable=true]")) return;
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === "z") {
        if (undoLast()) e.preventDefault();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undoLast]);

  return (
    <div aria-live="polite" role="status" className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex flex-col items-center gap-2 px-4">
      {toasts.map((x) => (
        <div
          key={x.id}
          className={`toast-in pointer-events-auto flex min-h-11 items-center gap-3 rounded-pill px-4 py-2 shadow-lg ${x.tone === "error" ? "bg-overdue-tint text-overdue-ink" : "bg-ink text-off-white"}`}
        >
          <span className="text-body">{x.message}</span>
          {x.undo && (
            <button
              type="button"
              onClick={() => {
                void x.undo?.();
                dismiss(x.id);
              }}
              className="rounded-pill bg-accent px-3 py-1 text-meta font-bold text-accent-fg"
            >
              {t("undo")}
            </button>
          )}
          <button type="button" onClick={() => dismiss(x.id)} aria-label={t("close")} className="opacity-70 hover:opacity-100">
            <X className="size-4" />
          </button>
        </div>
      ))}
    </div>
  );
}
