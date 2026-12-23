"use client";
import { useLocale, useTranslations } from "next-intl";
import { useQuestionResults } from "@/lib/api-client/feedback-queries";
import { formatAgo } from "@/lib/format";
import type { AdminQuestion } from "@/shared/contracts/feedback";
import { localized, resultRows } from "@/shared/domain/feedback";
import { ListState } from "./parts";

/** A bar per option with its count and share; text answers as a list. Never who answered. */
export function QuestionResultsPanel({ q }: { q: AdminQuestion }) {
  const t = useTranslations("feedback.manage");
  const locale = useLocale();
  const results = useQuestionResults(q.id);
  const r = results.data;
  return (
    <div className="mt-4 border-t border-line pt-4">
      <ListState loading={results.isPending} failed={results.isError && !r} onRetry={() => void results.refetch()} empty={null}>
        {r && (
          <>
            <p className="text-meta text-muted">
              {t("answered", { count: r.answered })} · {t("skipped", { count: r.skipped })}
            </p>
            {q.kind === "text" ? (
              <ul className="cfpp-scroll mt-3 grid max-h-96 grid-cols-1 gap-2 overflow-y-auto" tabIndex={0} aria-label={t("answers")}>
                {r.texts.map((x, i) => (
                  <li key={i} className="rounded-input bg-paper px-3 py-2">
                    <p dir="auto" className="text-start break-words whitespace-pre-line">
                      {x.text}
                    </p>
                    <p className="mt-1 text-meta text-muted">{formatAgo(x.createdAt, locale)}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <ul data-results className="mt-3 grid grid-cols-1 gap-3">
                {resultRows(q, r).map(({ option, count, percent }) => (
                  <li key={option.id}>
                    <div className="flex items-baseline justify-between gap-3">
                      <span dir="auto" className="min-w-0 break-words">
                        {localized(option.he, option.en, locale)}
                      </span>
                      <span className="tabular shrink-0 text-meta font-semibold">
                        {count} · {percent}%
                      </span>
                    </div>
                    <div aria-hidden className="mt-1 h-2.5 overflow-hidden rounded-pill bg-paper">
                      <div className="h-full rounded-pill bg-accent" style={{ width: `${percent}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {q.kind === "multiple" && <p className="mt-3 text-meta text-muted">{t("over100")}</p>}
          </>
        )}
      </ListState>
    </div>
  );
}
