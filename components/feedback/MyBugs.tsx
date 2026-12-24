"use client";
import { useLocale, useTranslations } from "next-intl";
import { useDeleteBug, useMyBugs } from "@/lib/api-client/feedback-queries";
import { formatAgo } from "@/lib/format";
import { toast, toastError } from "@/lib/stores/toast";
import type { Bug, BugStatus } from "@/shared/contracts/feedback";
import { Gallery } from "./Gallery";
import { DeleteButton, useErrorText } from "./parts";

const TAG: Record<BugStatus, string> = {
  new: "bg-(--status-not-started-bg) text-(--status-not-started-ink)",
  in_progress: "bg-(--status-progress-bg) text-(--status-progress-ink)",
  fixed: "bg-(--status-submitted-bg) text-(--status-submitted-ink)",
  closed: "bg-(--status-ignored-bg) text-(--status-ignored-ink)",
};

/** My bug reports. Hidden when there are none, and when they can't load: the rest of the page matters more. */
export function MyBugs() {
  const t = useTranslations("feedback.bug");
  const bugs = useMyBugs().data ?? [];
  if (bugs.length === 0) return null;
  return (
    <div className="grid grid-cols-1 gap-3">
      <h2 className="text-meta font-semibold text-muted">{t("mine")}</h2>
      <ul data-bugs className="grid grid-cols-1 gap-3">
        {bugs.map((b) => (
          <Card key={b.id} b={b} />
        ))}
      </ul>
    </div>
  );
}

function Card({ b }: { b: Bug }) {
  const t = useTranslations("feedback.bug");
  const locale = useLocale();
  const errorText = useErrorText();
  const remove = useDeleteBug();
  return (
    <li className="rounded-card bg-surface p-5 shadow-sm">
      <p dir="auto" className="text-start break-words whitespace-pre-line">
        {b.body}
      </p>
      <Gallery images={b.images} />
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-meta text-muted">
        <span className={`rounded-pill px-2 py-0.5 font-semibold whitespace-nowrap ${TAG[b.status]}`}>{t(`status.${b.status}`)}</span>
        <span>{formatAgo(b.createdAt, locale)}</span>
        <DeleteButton
          label={t("delete")}
          subject={[...b.body].slice(0, 80).join("")}
          confirm={t("deleteConfirm")}
          busy={remove.isPending}
          onConfirm={() => remove.mutate(b.id, { onSuccess: () => toast(t("deleted")), onError: (e) => toastError(errorText(e)) })}
        />
      </div>
    </li>
  );
}
