"use client";
import { MessageCircleQuestion } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { ApiError } from "@/lib/api-client/fetcher";
import { useAnswer, useOpenQuestions } from "@/lib/api-client/feedback-queries";
import { toast, toastError } from "@/lib/stores/toast";
import type { Answer } from "@/shared/contracts/feedback";
import { EMPTY_DRAFT, QuestionFields, draftToAnswer } from "./QuestionFields";
import { useErrorText } from "./parts";

/** Our open questions, one at a time. Nothing to answer: nothing shown. */
export function QuestionCard() {
  const t = useTranslations("feedback");
  const errorText = useErrorText();
  const questions = useOpenQuestions();
  const send = useAnswer();
  const [handled, setHandled] = useState(0);
  const [entry, setEntry] = useState({ id: "", draft: EMPTY_DRAFT });
  const card = useRef<HTMLElement>(null);
  /** isPending changes only on the next render: this also stops the second half of a double click. */
  const busy = useRef(false);
  const waiting = questions.data ?? [];
  const q = waiting[0];

  // After an answer the form is replaced: carry the keyboard to the next question, or to the page title.
  useEffect(() => {
    if (handled) (card.current?.querySelector<HTMLElement>("[data-question]") ?? document.getElementById("feedback-title"))?.focus();
  }, [handled]);

  if (!q) return null;
  const draft = entry.id === q.id ? entry.draft : EMPTY_DRAFT;
  const answer = draftToAnswer(q, draft);
  const submit = (a: Answer) => {
    if (busy.current) return;
    busy.current = true;
    send.mutate(
      { id: q.id, answer: a },
      {
        onSuccess: () => {
          setHandled((n) => n + 1);
          if (!("skip" in a)) toast(t("thanks"));
        },
        onError: (e) => toastError(e instanceof ApiError && (e.status === 404 || e.status === 409) ? t("questionClosed") : errorText(e)),
        onSettled: () => {
          busy.current = false;
        },
      },
    );
  };
  const total = handled + waiting.length;

  return (
    <section ref={card} aria-label={t("question")} className="rounded-card bg-sky p-5 text-ink shadow-sm">
      <div className="mb-3 flex items-center justify-between gap-3 text-meta font-semibold text-sky-ink">
        <span className="inline-flex items-center gap-1.5">
          <MessageCircleQuestion aria-hidden className="size-4" /> {t("question")}
        </span>
        {total > 1 && <span className="tabular">{t("counter", { n: handled + 1, total })}</span>}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (answer) submit(answer);
        }}
      >
        <QuestionFields key={q.id} q={q} draft={draft} onChange={(d) => setEntry({ id: q.id, draft: d })} />
        <div className="mt-4 flex items-center justify-between gap-3">
          <Button type="submit" disabled={!answer || send.isPending}>
            {t("send")}
          </Button>
          <button type="button" disabled={send.isPending} onClick={() => submit({ skip: true })} className="h-10 rounded-pill px-3 text-meta font-semibold text-sky-ink underline underline-offset-2">
            {t("skip")}
          </button>
        </div>
      </form>
    </section>
  );
}
