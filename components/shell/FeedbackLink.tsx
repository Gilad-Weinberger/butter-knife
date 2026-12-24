"use client";
import { Lightbulb } from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { NotifyDot } from "@/components/ui/NotifyDot";
import { useAdminSummary, useNotifications } from "@/lib/api-client/feedback-queries";

/** The dot: a question from us waits for an answer or, for admins, a request waits for approval or a bug was reported. */
export function FeedbackLink() {
  const t = useTranslations("feedback");
  const questions = useNotifications().data?.openQuestions ?? 0;
  const summary = useAdminSummary().data;
  const pending = (summary?.pending ?? 0) + (summary?.newBugs ?? 0);
  return (
    <Link href="/app/feedback" className="inline-flex h-9 items-center gap-2 rounded-input px-2 text-body font-medium text-muted outline-none hover:bg-paper hover:text-ink focus-visible:shadow-(--focus-ring)">
      <span className="relative">
        <Lightbulb aria-hidden className="size-5" />
        {(questions > 0 || pending > 0) && <NotifyDot label={questions > 0 ? t("dotQuestion") : t("dotPending")} />}
      </span>
      <span className="sr-only sm:not-sr-only">{t("title")}</span>
    </Link>
  );
}
