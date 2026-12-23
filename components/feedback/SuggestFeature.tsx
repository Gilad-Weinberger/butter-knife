"use client";
import { Lightbulb, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { useCreateRequest } from "@/lib/api-client/feedback-queries";
import { toast } from "@/lib/stores/toast";
import { BODY_MAX, TITLE_MAX, TITLE_MIN } from "@/shared/contracts/feedback";
import { FIELD, useErrorText } from "./parts";

/**
 * A button and its dialog. A native modal <dialog>: the browser keeps focus inside, closes it on
 * Escape and returns focus to the button. The text stays when it closes, so nothing typed is lost.
 */
export function SuggestFeature() {
  const t = useTranslations("feedback");
  const tc = useTranslations("common");
  const errorText = useErrorText();
  const dialog = useRef<HTMLDialogElement>(null);
  /** The key of the last attempt: sending the same text again can't create a second request. */
  const attempt = useRef({ text: "", key: "" });
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [short, setShort] = useState(false);
  const create = useCreateRequest();
  /** isPending changes only on the next render: this also stops the second half of a double click. */
  const busy = useRef(false);

  const submit = () => {
    if (busy.current) return;
    if (title.trim().length < TITLE_MIN) {
      setShort(true);
      document.getElementById("suggest-title")?.focus();
      return;
    }
    const values = { title: title.trim(), body: body.trim() };
    const text = JSON.stringify(values);
    if (attempt.current.text !== text) attempt.current = { text, key: crypto.randomUUID() };
    busy.current = true;
    create.mutate(
      { body: values, key: attempt.current.key },
      {
        onSuccess: () => {
          attempt.current = { text: "", key: "" };
          setTitle("");
          setBody("");
          dialog.current?.close();
          toast(t("sent"));
        },
        onSettled: () => {
          busy.current = false;
        },
      },
    );
  };

  return (
    <section aria-label={t("suggest")} className="rounded-card bg-surface p-5 shadow-sm">
      <p className="text-muted">{t("suggestIntro")}</p>
      <Button className="mt-4 w-full" onClick={() => dialog.current?.showModal()}>
        <Lightbulb aria-hidden className="size-4" /> {t("suggest")}
      </Button>
      <dialog
        ref={dialog}
        aria-labelledby="suggest-heading"
        onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-card bg-surface p-0 text-ink shadow-lg backdrop:bg-black/30"
      >
        <form
          noValidate
          className="grid gap-4 p-6"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <div className="flex items-center justify-between gap-3">
            <h2 id="suggest-heading" className="font-display text-title font-black">
              {t("suggest")}
            </h2>
            <button type="button" aria-label={tc("close")} onClick={() => dialog.current?.close()} className="grid size-9 place-items-center rounded-pill text-muted hover:bg-paper">
              <X aria-hidden className="size-5" />
            </button>
          </div>
          <div className="grid gap-1.5">
            <label htmlFor="suggest-title" className="text-meta font-semibold text-muted">
              {t("titleLabel")}
            </label>
            <input
              id="suggest-title"
              dir="auto"
              autoFocus
              value={title}
              maxLength={TITLE_MAX}
              aria-invalid={short}
              aria-describedby={short ? "suggest-title-error" : undefined}
              onChange={(e) => {
                setTitle(e.target.value);
                setShort(false);
              }}
              className={FIELD}
            />
            {short && (
              <p id="suggest-title-error" role="alert" className="text-meta text-overdue-ink">
                {t("titleShort", { min: TITLE_MIN })}
              </p>
            )}
          </div>
          <div className="grid gap-1.5">
            <label htmlFor="suggest-body" className="text-meta font-semibold text-muted">
              {t("bodyLabel")}
            </label>
            <textarea id="suggest-body" dir="auto" rows={4} value={body} maxLength={BODY_MAX} onChange={(e) => setBody(e.target.value)} className={`${FIELD} resize-y`} />
            {body.length > BODY_MAX - 200 && (
              <p className="tabular text-meta text-muted" dir="ltr">
                {body.length} / {BODY_MAX}
              </p>
            )}
          </div>
          <p className="text-meta whitespace-pre-line text-muted">{t("privacy")}</p>
          {create.isError && (
            <p role="alert" className="rounded-tile bg-overdue-tint p-3 text-meta text-overdue-ink">
              {errorText(create.error)}
            </p>
          )}
          <Button type="submit" disabled={create.isPending}>
            {t("send")}
          </Button>
        </form>
      </dialog>
    </section>
  );
}
