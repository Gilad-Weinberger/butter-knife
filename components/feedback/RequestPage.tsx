"use client";
import { ArrowLeft } from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Toaster } from "@/components/ui/Toaster";
import { ApiError } from "@/lib/api-client/fetcher";
import { useFeatureRequest } from "@/lib/api-client/feedback-queries";
import type { FeatureRequest } from "@/shared/contracts/feedback";
import { Comments } from "./Comments";
import { Gallery } from "./Gallery";
import { DeleteRequest, PublishedDate, VoteButton } from "./RequestFeed";
import { ListState, StatusDot, isUnpublished } from "./parts";

/** /app/feedback/:id: the request stays in view in a side column, its comments beside it. */
export function RequestPage({ id }: { id: string }) {
  const t = useTranslations("feedback");
  const request = useFeatureRequest(id);
  // Also when a refetch finds that a request already on screen was deleted or hidden.
  const gone = request.error instanceof ApiError && request.error.status === 404;
  return (
    <div className="mx-auto grid w-full max-w-5xl grid-cols-1 gap-4 self-start pb-10">
      <Link href="/app/feedback" className="inline-flex w-fit items-center gap-1.5 rounded-pill px-3 py-1.5 text-meta font-semibold text-muted hover:bg-surface">
        <ArrowLeft className="rtl-flip size-4" aria-hidden /> {t("backToFeed")}
      </Link>
      <ListState
        loading={request.isPending}
        failed={request.isError && !request.data && !gone}
        onRetry={() => void request.refetch()}
        empty={gone ? t("gone") : null}
      >
        {request.data && (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[20rem_minmax(0,1fr)]">
            <RequestDetails r={request.data} />
            <Comments requestId={id} count={request.data.comments} />
          </div>
        )}
      </ListState>
      <Toaster />
    </div>
  );
}

function RequestDetails({ r }: { r: FeatureRequest }) {
  const t = useTranslations("feedback");
  const router = useRouter();
  return (
    <article data-request className="relative self-start [scrollbar-width:thin] rounded-card bg-surface p-5 shadow-sm lg:sticky lg:top-0 lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto">
      {!isUnpublished(r.status) && (
        <>
          <StatusDot status={r.status} className="absolute start-2.5 top-2.5" />
          <span className="sr-only">{t(`status.${r.status}`)}</span>
        </>
      )}
      <div className="flex items-start gap-4">
        <h1 dir="auto" className="min-w-0 flex-1 text-start font-display text-title font-black break-words">
          {r.title}
        </h1>
        <VoteButton r={r} />
      </div>
      {r.body && (
        <p dir="auto" className="mt-3 text-start break-words whitespace-pre-line text-muted">
          {r.body}
        </p>
      )}
      <Gallery images={r.images} large />
      <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 text-meta text-muted">
        {r.publishedAt && <PublishedDate iso={r.publishedAt} />}
        {r.mine && <span>{t("yours")}</span>}
        {r.mine && <DeleteRequest r={r} onDeleted={() => router.replace("/app/feedback")} />}
      </div>
    </article>
  );
}
