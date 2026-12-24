"use client";
import { ChevronUp, MessageCircle } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { useDeleteRequest, useFeatureRequests, useVote } from "@/lib/api-client/feedback-queries";
import { formatDate } from "@/lib/format";
import { toast, toastError } from "@/lib/stores/toast";
import { FEED_SORTS, FEED_VIEWS, type FeatureRequest, type FeedSort, type FeedView } from "@/shared/contracts/feedback";
import { isVotable } from "@/shared/domain/feedback";
import { Gallery, PicturePreview } from "./Gallery";
import { MyBugs } from "./MyBugs";
import { Chips, DeleteButton, ListState, StatusDot, StatusTag, isUnpublished, useErrorText } from "./parts";

export function RequestFeed() {
  const t = useTranslations("feedback");
  const [view, setView] = useState<FeedView>("all");
  const [sort, setSort] = useState<FeedSort>("top");
  const feed = useFeatureRequests(view, sort);
  const pages = feed.data?.pages ?? [];
  // Votes and new requests shift the pages: the same request can arrive on two of them.
  const items = [...new Map(pages.flatMap((p) => p.items).map((r) => [r.id, r])).values()];
  const unpublished = pages[0]?.unpublished ?? [];

  return (
    <section aria-label={t("requests")} className="grid min-w-0 grid-cols-1 content-start gap-4">
      <MyBugs />
      {unpublished.length > 0 && (
        <div className="grid grid-cols-1 gap-3">
          <h2 className="text-meta font-semibold text-muted">{t("mine")}</h2>
          <ul className="grid grid-cols-1 gap-3">
            {unpublished.map((r) => (
              <RequestCard key={r.id} r={r} />
            ))}
          </ul>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Chips label={t("filter")} value={view} onSelect={setView} options={FEED_VIEWS.map((id) => ({ id, label: t(`view.${id}`) }))} />
        <Chips label={t("sortBy")} value={sort} onSelect={setSort} options={FEED_SORTS.map((id) => ({ id, label: t(`sort.${id}`) }))} />
      </div>
      <ListState
        loading={feed.isPending}
        failed={feed.isError && !feed.data}
        onRetry={() => void feed.refetch()}
        empty={items.length ? null : t(view === "all" ? "empty" : "emptyView")}
      >
        <ul data-feed className="grid grid-cols-1 gap-3">
          {items.map((r) => (
            <RequestCard key={r.id} r={r} />
          ))}
        </ul>
        {feed.hasNextPage && (
          <Button variant="secondary" className="justify-self-center" disabled={feed.isFetchingNextPage} onClick={() => void feed.fetchNextPage()}>
            {t("more")}
          </Button>
        )}
      </ListState>
    </section>
  );
}

const DATE = { day: "numeric", month: "short", year: "numeric" } as const;

/** The day the request was published. */
export function PublishedDate({ iso }: { iso: string }) {
  const locale = useLocale();
  return <time dateTime={iso}>{formatDate(iso, locale, DATE)}</time>;
}

const CARD = "flex gap-4 rounded-card bg-surface p-5 shadow-sm";

/** The whole card opens the request's page: the title's link is stretched over it, under the vote button. */
function RequestCard({ r }: { r: FeatureRequest }) {
  const t = useTranslations("feedback");
  if (isUnpublished(r.status)) return <UnpublishedCard r={r} status={r.status} />;
  return (
    <li className={`${CARD} relative transition-shadow duration-(--dur-fast) hover:shadow-md`}>
      {/* Both columns reach into the card's padding: the date and the comment count share the bottom row, and short cards stay short. */}
      <div className="-mb-1 flex min-w-0 flex-1 flex-col">
        <h3 className="font-semibold">
          <Link href={`/app/feedback/${r.id}`} className="outline-none after:absolute after:inset-0 after:rounded-card focus-visible:after:shadow-(--focus-ring)">
            {/* Outside the title's own direction, so the corner follows the page's language. */}
            <StatusDot status={r.status} className="absolute start-2.5 top-2.5 z-10" />
            <span dir="auto" className="block text-start break-words">
              {r.title}
            </span>
          </Link>
        </h3>
        {r.body && (
          <p dir="auto" className="mt-1 line-clamp-4 text-start break-words whitespace-pre-line text-muted">
            {r.body}
          </p>
        )}
        <PicturePreview images={r.images} />
        <p data-meta className="mt-auto flex min-h-10 flex-wrap items-center gap-x-3 gap-y-1 pt-6 text-meta text-muted">
          <span className="sr-only">{t(`status.${r.status}`)}</span>
          {r.publishedAt && <PublishedDate iso={r.publishedAt} />}
          {r.mine && <span>{t("yours")}</span>}
        </p>
      </div>
      <div className="-mt-3 -mb-1 -me-2 flex shrink-0 flex-col items-center justify-between gap-3">
        <VoteButton r={r} />
        <span data-comments className="inline-flex h-4 items-center gap-1 text-meta font-semibold text-muted">
          <MessageCircle aria-hidden className="size-3.5" />
          <span aria-hidden className="tabular">
            {r.comments}
          </span>
          <span className="sr-only">{t("commentCount", { count: r.comments })}</span>
        </span>
      </div>
    </li>
  );
}

/** Seen by its writer only: nothing to vote on or to open yet. */
function UnpublishedCard({ r, status }: { r: FeatureRequest; status: "pending" | "hidden" }) {
  return (
    <li className={CARD}>
      <div className="min-w-0 flex-1">
        <h3 dir="auto" className="text-start font-semibold break-words">
          {r.title}
        </h3>
        {r.body && (
          <p dir="auto" className="mt-1 text-start break-words whitespace-pre-line text-muted">
            {r.body}
          </p>
        )}
        <Gallery images={r.images} />
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
          <StatusTag status={status} />
          <DeleteRequest r={r} />
        </div>
      </div>
    </li>
  );
}

export function DeleteRequest({ r, onDeleted }: { r: FeatureRequest; onDeleted?: () => void }) {
  const t = useTranslations("feedback");
  const errorText = useErrorText();
  const remove = useDeleteRequest();
  return (
    <DeleteButton
      label={t("delete")}
      subject={r.title}
      confirm={t("deleteConfirm")}
      note={t("deleteNote")}
      busy={remove.isPending}
      onConfirm={() =>
        remove.mutate(r.id, {
          onSuccess: () => {
            toast(t("deleted"));
            onDeleted?.();
          },
          onError: (e) => toastError(errorText(e)),
        })
      }
    />
  );
}

export function VoteButton({ r }: { r: FeatureRequest }) {
  const t = useTranslations("feedback");
  const errorText = useErrorText();
  const vote = useVote();
  return (
    <button
      type="button"
      aria-pressed={r.voted}
      aria-label={t("vote", { title: r.title, count: r.votes })}
      disabled={vote.isPending || (!isVotable(r.status) && !r.voted)}
      onClick={() => vote.mutate({ id: r.id, voted: !r.voted }, { onError: (e) => toastError(errorText(e)) })}
      className="relative z-10 grid min-h-15 w-14 shrink-0 place-items-center content-center rounded-tile bg-paper py-1.5 font-semibold transition-colors duration-(--dur-fast) enabled:hover:bg-line aria-pressed:bg-ink aria-pressed:text-bg enabled:aria-pressed:hover:bg-ink enabled:aria-pressed:hover:opacity-90"
    >
      <ChevronUp aria-hidden className="size-5" />
      <span className="tabular">{r.votes}</span>
    </button>
  );
}
