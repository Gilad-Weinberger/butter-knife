"use client";
import { Plus, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { useSaveQuestion } from "@/lib/api-client/feedback-queries";
import { announce } from "@/lib/stores/toast";
import { OPTIONS_MAX, OPTIONS_MIN, OPTION_MAX, PROMPT_MAX, QUESTION_KINDS, QuestionBody, type AdminQuestion, type Question, type QuestionKind } from "@/shared/contracts/feedback";
import { EMPTY_DRAFT, QuestionFields } from "./QuestionFields";
import { FIELD, useErrorText } from "./parts";

/** Writes a draft. Students see nothing until it is opened from the list. */
export function QuestionEditor({ question, onDone }: { question: AdminQuestion | null; onDone: () => void }) {
  const t = useTranslations("feedback.manage");
  const tf = useTranslations("feedback");
  const errorText = useErrorText();
  const save = useSaveQuestion();
  /** isPending changes only on the next render: this also stops the second half of a double click. */
  const busy = useRef(false);
  const [kind, setKind] = useState<QuestionKind>(question?.kind ?? "single");
  const [he, setHe] = useState(question?.promptHe ?? "");
  const [english, setEnglish] = useState(question ? question.promptEn !== null : false);
  const [en, setEn] = useState(question?.promptEn ?? "");
  const [options, setOptions] = useState<{ key: number; he: string; en: string }[]>(() =>
    question?.options.length ? question.options.map((o, i) => ({ key: i, he: o.he, en: o.en ?? "" })) : [0, 1].map((key) => ({ key, he: "", en: "" })),
  );
  const parsed = QuestionBody.safeParse({
    kind,
    promptHe: he,
    promptEn: english ? en : null,
    options: kind === "text" ? [] : options.map((o) => ({ he: o.he, en: english ? o.en : null })),
  });
  const setOption = (key: number, patch: { he?: string; en?: string }) => setOptions(options.map((o) => (o.key === key ? { ...o, ...patch } : o)));
  const preview: Question = {
    id: "preview",
    kind,
    promptHe: he || "…",
    promptEn: english ? en || null : null,
    options: options.map((o) => ({ id: String(o.key), he: o.he || "…", en: english ? o.en || null : null })),
  };

  return (
    <form
      aria-label={t(question ? "edit" : "newQuestion")}
      className="grid gap-5 rounded-card bg-surface p-5 shadow-sm"
      onSubmit={(e) => {
        e.preventDefault();
        if (!parsed.success || busy.current) return;
        busy.current = true;
        save.mutate(
          { id: question?.id ?? null, body: parsed.data },
          {
            onSuccess: () => {
              announce(t("saved"));
              onDone();
            },
            onSettled: () => {
              busy.current = false;
            },
          },
        );
      }}
    >
      <div role="group" aria-label={t("type")} className="flex flex-wrap gap-1.5">
        {QUESTION_KINDS.map((k) => (
          <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} className="rounded-pill bg-paper px-4 py-1.5 text-meta font-semibold aria-pressed:bg-ink aria-pressed:text-bg">
            {t(`kind.${k}`)}
          </button>
        ))}
      </div>
      <label className="grid gap-1.5 text-meta font-semibold text-muted">
        {t("promptHe")}
        <input dir="rtl" value={he} maxLength={PROMPT_MAX} onChange={(e) => setHe(e.target.value)} className={`${FIELD} font-normal text-ink`} />
      </label>
      <label className="flex w-fit items-center gap-2 text-meta font-semibold text-muted">
        <input type="checkbox" checked={english} onChange={(e) => setEnglish(e.target.checked)} className="size-4 accent-(--accent)" />
        {t("addEnglish")}
      </label>
      {english && (
        <label className="grid gap-1.5 text-meta font-semibold text-muted">
          {t("promptEn")}
          <input dir="ltr" value={en} maxLength={PROMPT_MAX} onChange={(e) => setEn(e.target.value)} className={`${FIELD} font-normal text-ink`} />
        </label>
      )}
      {kind !== "text" && (
        <fieldset className="grid gap-2">
          <legend className="mb-1.5 text-meta font-semibold text-muted">{t("options")}</legend>
          {options.map((o, i) => (
            <div key={o.key} className="flex items-start gap-2">
              <div className="grid min-w-0 flex-1 gap-2 sm:grid-flow-col sm:auto-cols-fr">
                <input dir="rtl" aria-label={t("optionHe", { n: i + 1 })} value={o.he} maxLength={OPTION_MAX} onChange={(e) => setOption(o.key, { he: e.target.value })} className={FIELD} />
                {english && <input dir="ltr" aria-label={t("optionEn", { n: i + 1 })} value={o.en} maxLength={OPTION_MAX} onChange={(e) => setOption(o.key, { en: e.target.value })} className={FIELD} />}
              </div>
              <button
                type="button"
                aria-label={t("removeOption", { n: i + 1 })}
                disabled={options.length <= OPTIONS_MIN}
                onClick={() => setOptions(options.filter((x) => x.key !== o.key))}
                className="grid size-10 shrink-0 place-items-center rounded-pill text-muted hover:bg-paper disabled:opacity-40"
              >
                <X aria-hidden className="size-4" />
              </button>
            </div>
          ))}
          {options.length < OPTIONS_MAX && (
            <button
              type="button"
              onClick={() => setOptions([...options, { key: Math.max(...options.map((o) => o.key)) + 1, he: "", en: "" }])}
              className="inline-flex h-9 w-fit items-center gap-1.5 rounded-pill px-3 text-meta font-semibold text-muted hover:bg-paper"
            >
              <Plus aria-hidden className="size-4" /> {t("addOption")}
            </button>
          )}
        </fieldset>
      )}
      <div className="grid gap-1.5">
        <p className="text-meta font-semibold text-muted">{t("preview")}</p>
        <div className="max-w-80 rounded-card bg-sky p-5">
          <QuestionFields q={preview} draft={EMPTY_DRAFT} onChange={() => {}} disabled />
        </div>
      </div>
      {save.isError && (
        <p role="alert" className="rounded-tile bg-overdue-tint p-3 text-meta text-overdue-ink">
          {errorText(save.error)}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={!parsed.success || save.isPending}>
          {t("saveDraft")}
        </Button>
        <Button variant="ghost" onClick={onDone}>
          {tf("cancel")}
        </Button>
        <p className="text-meta text-muted">{t("draftNote")}</p>
      </div>
    </form>
  );
}
