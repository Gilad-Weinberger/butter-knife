"use client";
import { ArrowLeft } from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useSyncExternalStore } from "react";
import { Toaster } from "@/components/ui/Toaster";
import { useAdminSummary, useIsAdmin } from "@/lib/api-client/feedback-queries";
import { ManageView } from "./ManageView";
import { QuestionCard } from "./QuestionCard";
import { RequestFeed } from "./RequestFeed";
import { SuggestFeature } from "./SuggestFeature";

const subscribeHash = (cb: () => void) => {
  window.addEventListener("hashchange", cb);
  return () => window.removeEventListener("hashchange", cb);
};
const readHash = () => window.location.hash.slice(1);

/** /app/feedback: our question and "suggest a feature" in a side column, the requests beside it. Admins also get #manage. */
export function FeedbackView() {
  const t = useTranslations("feedback");
  const admin = useIsAdmin();
  const hash = useSyncExternalStore(subscribeHash, readHash, () => "");
  const manage = admin && hash === "manage";
  return (
    <div className="mx-auto grid w-full max-w-5xl grid-cols-1 gap-4 self-start pb-10">
      <Link href="/app" className="inline-flex w-fit items-center gap-1.5 rounded-pill px-3 py-1.5 text-meta font-semibold text-muted hover:bg-surface">
        <ArrowLeft className="rtl-flip size-4" aria-hidden /> {t("back")}
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 id="feedback-title" tabIndex={-1} className="font-display text-display font-black outline-none">
          {t("title")}
        </h1>
        {admin && <ViewSwitch manage={manage} />}
      </div>
      {manage ? (
        <ManageView />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[20rem_minmax(0,1fr)]">
          <div data-side className="grid gap-4 self-start lg:sticky lg:top-0">
            <QuestionCard />
            <SuggestFeature />
          </div>
          <RequestFeed />
        </div>
      )}
      <Toaster />
    </div>
  );
}

function ViewSwitch({ manage }: { manage: boolean }) {
  const t = useTranslations("feedback");
  const summary = useAdminSummary().data;
  const pending = (summary?.pending ?? 0) + (summary?.newBugs ?? 0);
  const cls = "rounded-pill px-4 py-1.5 text-meta font-semibold text-muted aria-[current=page]:bg-ink aria-[current=page]:text-bg";
  return (
    <nav aria-label={t("switch")} className="flex gap-1 rounded-pill bg-surface p-1 shadow-sm">
      <a href="#feed" aria-current={manage ? undefined : "page"} className={cls}>
        {t("feed")}
      </a>
      <a href="#manage" aria-current={manage ? "page" : undefined} className={cls}>
        {t("manage.title")}
        {pending > 0 && ` · ${pending}`}
      </a>
    </nav>
  );
}
