"use client";
import { CircleAlert, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { UNDO_MS, useToasts } from "@/lib/stores/toast";

/**
 * Toasts for major actions (deletes, errors) with Undo (3 s) and ⌘Z / Ctrl+Z.
 * Also the polite live region: quiet announcements are read out but never drawn.
 */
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
    <div aria-live="polite" role="status" className="pointer-events-none fixed inset-x-0 bottom-5 z-50 flex flex-col items-center gap-2 px-4">
      {toasts.map((x) =>
        x.quiet ? (
          <span key={x.id} className="sr-only">
            {x.message}
          </span>
        ) : (
          <div
            key={x.id}
            data-tone={x.tone ?? "default"}
            className="toast-card toast-in pointer-events-auto relative flex min-h-11 items-center gap-3 overflow-hidden rounded-pill py-2 ps-4 pe-2"
          >
            {x.tone === "error" ? (
              <CircleAlert aria-hidden className="size-4 shrink-0 text-overdue-ink" />
            ) : (
              <span aria-hidden className="toast-dot size-1.5 shrink-0 rounded-full" />
            )}
            <span className="text-body">{x.message}</span>
            {x.undo && (
              <button
                type="button"
                onClick={() => {
                  void x.undo?.();
                  dismiss(x.id);
                }}
                className="toast-undo rounded-pill px-3 py-1 text-meta font-semibold"
              >
                {t("undo")}
              </button>
            )}
            <button
              type="button"
              onClick={() => dismiss(x.id)}
              aria-label={t("close")}
              className="grid size-7 place-items-center rounded-full opacity-60 transition-opacity hover:opacity-100"
            >
              <X className="size-4" />
            </button>
            {x.undo && <span aria-hidden className="toast-timer" style={{ animationDuration: `${UNDO_MS}ms` }} />}
          </div>
        ),
      )}
    </div>
  );
}
