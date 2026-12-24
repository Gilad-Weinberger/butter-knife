"use client";
import { X, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useRef, type ReactNode, type RefObject } from "react";
import { Button } from "@/components/ui/Button";
import type { Pictures } from "./use-pictures";

export const DIALOG = "m-auto w-[calc(100%-2rem)] max-w-md rounded-card bg-surface p-0 text-ink shadow-lg backdrop:bg-black/30";

/**
 * A button and its form in a dialog, shared by "Suggest a feature" and "Report a bug". A native
 * modal <dialog>: the browser keeps focus inside, closes it on Escape and returns focus to the
 * button. The text stays when it closes, so nothing typed is lost.
 */
export function FeedbackDialog({ ref, title, icon: Icon, variant, pictures, note, error, busy, onSubmit, children }: {
  ref: RefObject<HTMLDialogElement | null>;
  title: string;
  icon: LucideIcon;
  variant?: "secondary";
  pictures: Pictures;
  note: string;
  error: string | null;
  busy: boolean;
  onSubmit: () => void;
  children: ReactNode;
}) {
  const t = useTranslations("feedback");
  const tc = useTranslations("common");
  const id = useId();
  const pressedOutside = useRef(false);
  return (
    <>
      <Button variant={variant} className="w-full" onClick={() => ref.current?.showModal()}>
        <Icon aria-hidden className="size-4" /> {title}
      </Button>
      <dialog
        ref={ref}
        aria-labelledby={id}
        onPointerDown={(e) => (pressedOutside.current = e.target === e.currentTarget)}
        onClick={(e) => e.target === e.currentTarget && pressedOutside.current && e.currentTarget.close()}
        onPaste={(e) => {
          if (!e.clipboardData.files.length) return;
          e.preventDefault();
          pictures.add(e.clipboardData.files);
        }}
        className={DIALOG}
      >
        <form
          noValidate
          className="grid gap-4 p-6"
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit();
          }}
        >
          <div className="flex items-center justify-between gap-3">
            <h2 id={id} className="font-display text-title font-black">
              {title}
            </h2>
            <button type="button" aria-label={tc("close")} onClick={() => ref.current?.close()} className="grid size-9 place-items-center rounded-pill text-muted hover:bg-paper">
              <X aria-hidden className="size-5" />
            </button>
          </div>
          {children}
          <p className="text-meta whitespace-pre-line text-muted">{note}</p>
          {error && (
            <p role="alert" className="rounded-tile bg-overdue-tint p-3 text-meta text-overdue-ink">
              {error}
            </p>
          )}
          <Button type="submit" disabled={busy || pictures.waiting}>
            {t("send")}
          </Button>
        </form>
      </dialog>
    </>
  );
}

/** Sending the same thing again reuses its key, so it can't create a second one. A double click sends once. */
export function useSendOnce() {
  const attempt = useRef({ text: "", key: "" });
  const busy = useRef(false);
  return {
    /** Null while the previous one is still on its way. */
    start(values: unknown): string | null {
      if (busy.current) return null;
      busy.current = true;
      const text = JSON.stringify(values);
      if (attempt.current.text !== text) attempt.current = { text, key: crypto.randomUUID() };
      return attempt.current.key;
    },
    sent: () => (attempt.current = { text: "", key: "" }),
    settled: () => (busy.current = false),
  };
}
