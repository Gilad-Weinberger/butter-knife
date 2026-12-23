"use client";
import { ChevronUp } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { useDeleteRequest, useFeatureRequests, useVote } from "@/lib/api-client/feedback-queries";
import { formatAgo } from "@/lib/format";
import { toast, toastError } from "@/lib/stores/toast";
import { FEED_SORTS, FEED_VIEWS, type FeatureRequest, type FeedSort, type FeedView } from "@/shared/contracts/feedback";
import { isVotable } from "@/shared/domain/feedback";
import { Chips, ConfirmButton, ListState, StatusTag, useErrorText } from "./parts";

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

const isLong = (body: string) => body.length > 280 || body.split("\n").length > 4;

function RequestCard({ r }: { r: FeatureRequest }) {
  const t = useTranslations("feedback");
  const locale = useLocale();
  const errorText = useErrorText();
  const remove = useDeleteRequest();
  const [open, setOpen] = useState(false);
  const published = r.status !== "pending" && r.status !== "hidden";
  return (
    <li className="flex items-start gap-4 rounded-card bg-surface p-5 shadow-sm">
      <div className="min-w-0 flex-1">
        <h3 dir="auto" className="text-start font-semibold break-words">
          {r.title}
        </h3>
        {r.body && (
          <p dir="auto" className={`mt-1 text-start break-words whitespace-pre-line text-muted ${open ? "" : "line-clamp-4"}`}>
            {r.body}
          </p>
        )}
        {r.body && isLong(r.body) && (
          <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="mt-1 text-meta font-semibold underline">
            {t(open ? "less" : "readMore")}
          </button>
        )}
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-meta text-muted">
          <StatusTag status={r.status} />
          {r.publishedAt && <span>{formatAgo(r.publishedAt, locale)}</span>}
          {r.mine && published && <span>{t("yours")}</span>}
          {r.mine && (
            <ConfirmButton
              danger
              label={t("delete")}
              confirm={t("deleteConfirm")}
              note={t("deleteNote")}
              busy={remove.isPending}
              onConfirm={() => remove.mutate(r.id, { onSuccess: () => toast(t("deleted")), onError: (e) => toastError(errorText(e)) })}
            />
          )}
        </div>
      </div>
      {published && <VoteButton r={r} />}
    </li>
  );
}

function VoteButton({ r }: { r: FeatureRequest }) {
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
      className="grid min-h-14 w-14 shrink-0 place-items-center content-center rounded-tile bg-paper py-1.5 font-semibold transition-colors duration-(--dur-fast) enabled:hover:bg-line aria-pressed:bg-ink aria-pressed:text-bg enabled:aria-pressed:hover:bg-ink enabled:aria-pressed:hover:opacity-90"
    >
      <ChevronUp aria-hidden className="size-5" />
      <span className="tabular">{r.votes}</span>
    </button>
  );
}
