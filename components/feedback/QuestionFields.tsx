"use client";
import { useLocale, useTranslations } from "next-intl";
import { useId } from "react";
import { BODY_MAX, type Answer, type Question } from "@/shared/contracts/feedback";
import { localized } from "@/shared/domain/feedback";

export interface AnswerDraft {
  optionIds: string[];
  text: string;
}
export const EMPTY_DRAFT: AnswerDraft = { optionIds: [], text: "" };

/** null until there is something to send. */
export function draftToAnswer(q: Question, d: AnswerDraft): Answer | null {
  if (q.kind === "text") return d.text.trim() ? { text: d.text.trim() } : null;
  return d.optionIds.length ? { optionIds: d.optionIds } : null;
}

/** One question as students see it: also the preview in the editor. */
export function QuestionFields({ q, draft, onChange, disabled = false }: { q: Question; draft: AnswerDraft; onChange: (d: AnswerDraft) => void; disabled?: boolean }) {
  const t = useTranslations("feedback");
  const locale = useLocale();
  const name = useId();
  return (
    <fieldset disabled={disabled} className="grid min-w-0 gap-2">
      <legend dir="auto" tabIndex={-1} data-question className="mb-3 w-full text-start font-semibold break-words outline-none">
        {localized(q.promptHe, q.promptEn, locale)}
      </legend>
      {q.kind === "multiple" && <p className="text-meta text-muted">{t("pickSeveral")}</p>}
      {q.kind === "text" ? (
        <textarea
          dir="auto"
          rows={3}
          aria-label={t("yourAnswer")}
          value={draft.text}
          maxLength={BODY_MAX}
          onChange={(e) => onChange({ ...draft, text: e.target.value })}
          className="w-full resize-y rounded-input bg-surface px-3 py-2 outline-none focus-visible:shadow-(--focus-ring)"
        />
      ) : (
        q.options.map((o) => {
          const checked = draft.optionIds.includes(o.id);
          return (
            <label key={o.id} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-input bg-surface px-3 py-2 has-checked:shadow-[inset_0_0_0_2px_var(--accent)]">
              <input
                type={q.kind === "single" ? "radio" : "checkbox"}
                name={name}
                checked={checked}
                onChange={() => onChange({ ...draft, optionIds: q.kind === "single" ? [o.id] : checked ? draft.optionIds.filter((x) => x !== o.id) : [...draft.optionIds, o.id] })}
                className="size-4 shrink-0 accent-(--accent)"
              />
              <span dir="auto" className="min-w-0 flex-1 text-start break-words">
                {localized(o.he, o.en, locale)}
              </span>
            </label>
          );
        })
      )}
    </fieldset>
  );
}
