import type { Answer, FeatureStatus, Question, QuestionOption, QuestionResults } from "../contracts/feedback";

/** Mirrors private.request_votable (supabase/migrations/20261225120000_feedback.sql). */
export const isVotable = (s: FeatureStatus) => s === "open" || s === "planned" || s === "in_progress";

/** Whether the answer fits the question. */
export function checkAnswer(q: Pick<Question, "kind" | "options">, a: Answer): boolean {
  if ("skip" in a) return true;
  if ("text" in a) return q.kind === "text";
  if (q.kind === "text" || (q.kind === "single" && a.optionIds.length !== 1)) return false;
  return a.optionIds.every((id) => q.options.some((o) => o.id === id));
}

export interface ResultRow {
  option: QuestionOption;
  count: number;
  /** Of the people who answered, so "pick several" can pass 100 in total. */
  percent: number;
}

export function resultRows(q: Pick<Question, "options">, r: QuestionResults): ResultRow[] {
  return q.options
    .map((option) => {
      const count = r.counts[option.id] ?? 0;
      return { option, count, percent: r.answered ? Math.round((count / r.answered) * 100) : 0 };
    })
    .sort((a, b) => b.count - a.count);
}

/** The text in the reader's language; Hebrew when there is no English. */
export const localized = (he: string, en: string | null, locale: string) => (locale === "en" && en) || he;
