"use client";
import { useLocale, useTranslations } from "next-intl";
import { useId, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { useComments, useCreateComment, useDeleteComment, useIsAdmin } from "@/lib/api-client/feedback-queries";
import { useMe } from "@/lib/api-client/queries";
import { formatAgo } from "@/lib/format";
import { announce, toast, toastError } from "@/lib/stores/toast";
import { COMMENT_MAX, type Comment } from "@/shared/contracts/feedback";
import { DeleteButton, FIELD, ListState, useErrorText } from "./parts";

/** Everyone's comments, oldest first, with their writers' names. */
export function Comments({ requestId, count }: { requestId: string; count: number }) {
  const t = useTranslations("feedback");
  const heading = useRef<HTMLHeadingElement>(null);
  const headingId = useId();
  const me = useMe().data;
  const list = useComments(requestId);
  // My new comment is added at the end and comes again with its own page.
  const items = [...new Map((list.data?.pages ?? []).flatMap((p) => p.items).map((c) => [c.id, c])).values()].sort((a, b) => a.id - b.id);
  return (
    <section aria-labelledby={headingId} className="grid min-w-0 grid-cols-1 content-start gap-3">
      <h2 id={headingId} ref={heading} tabIndex={-1} className="font-display text-title font-black outline-none">
        {t("commentsHeading", { count })}
      </h2>
      <ListState loading={list.isPending} failed={list.isError && !list.data} onRetry={() => void list.refetch()} empty={items.length || list.hasNextPage ? null : t("noComments")}>
        <ul data-comment-list className="grid grid-cols-1 gap-3">
          {items.map((c) => (
            // The deleted card takes the focus with it: hand it to the heading.
            <CommentCard key={c.id} c={c} requestId={requestId} onDeleted={() => heading.current?.focus()} />
          ))}
        </ul>
        {list.hasNextPage && (
          <Button variant="secondary" className="justify-self-center" disabled={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>
            {t("more")}
          </Button>
        )}
      </ListState>
      {/* Keyed by the account: a draft never carries over to someone else. */}
      {me && <CommentForm key={me.id} requestId={requestId} name={me.displayName} />}
    </section>
  );
}

const excerpt = (s: string) => (s.length > 120 ? `${s.slice(0, 120).trimEnd()}…` : s);

function CommentCard({ c, requestId, onDeleted }: { c: Comment; requestId: string; onDeleted: () => void }) {
  const t = useTranslations("feedback");
  const locale = useLocale();
  const errorText = useErrorText();
  const admin = useIsAdmin();
  const remove = useDeleteComment(requestId);
  const confirmDelete = () =>
    // Not mutate's own callbacks: they are skipped once the card is gone.
    remove.mutateAsync(c).then(
      () => {
        toast(t("commentDeleted"));
        onDeleted();
      },
      (e: unknown) => toastError(errorText(e)),
    );
  return (
    <li className="rounded-card bg-surface p-5 shadow-sm">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-accent-soft text-meta font-semibold text-accent-ink">
          {[...c.authorName][0]}
        </span>
        <p className="min-w-0 flex-1 break-words">
          <bdi className="font-semibold">{c.authorName}</bdi> <span className="text-meta text-muted">· {formatAgo(c.createdAt, locale)}</span>
        </p>
        {(c.mine || admin) && <DeleteButton label={t("delete")} subject={excerpt(c.body)} confirm={t("deleteConfirm")} busy={remove.isPending} onConfirm={() => void confirmDelete()} />}
      </div>
      <p dir="auto" className="mt-2 text-start break-words whitespace-pre-line">
        {c.body}
      </p>
    </li>
  );
}

function CommentForm({ requestId, name }: { requestId: string; name: string }) {
  const t = useTranslations("feedback");
  const errorText = useErrorText();
  const id = useId();
  const [body, setBody] = useState("");
  const create = useCreateComment(requestId);
  /** The key of the last attempt: sending the same text again can't post it twice. */
  const attempt = useRef({ text: "", key: "" });
  /** isPending changes only on the next render: this also stops the second half of a double click. */
  const busy = useRef(false);
  const text = body.trim();

  const submit = () => {
    if (busy.current || !text) return;
    if (attempt.current.text !== text) attempt.current = { text, key: crypto.randomUUID() };
    busy.current = true;
    create.mutate(
      { body: text, key: attempt.current.key },
      {
        onSuccess: () => {
          attempt.current = { text: "", key: "" };
          setBody("");
          announce(t("commentSent"));
        },
        onSettled: () => {
          busy.current = false;
        },
      },
    );
  };

  return (
    <form
      noValidate
      className="grid gap-3 rounded-card bg-surface p-5 shadow-sm"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <label htmlFor={id} className="text-meta font-semibold text-muted">
        {t("writeComment")}
      </label>
      <textarea id={id} dir="auto" rows={3} value={body} maxLength={COMMENT_MAX} readOnly={create.isPending} onChange={(e) => setBody(e.target.value)} className={`${FIELD} resize-y`} />
      {body.length > COMMENT_MAX - 200 && (
        <p className="tabular text-meta text-muted" dir="ltr">
          {body.length} / {COMMENT_MAX}
        </p>
      )}
      {create.isError && (
        <p role="alert" className="rounded-tile bg-overdue-tint p-3 text-meta text-overdue-ink">
          {errorText(create.error)}
        </p>
      )}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <p className="min-w-0 flex-1 basis-48 text-meta break-words whitespace-pre-line text-muted">
          {t.rich("commentPrivacy", { name: () => <bdi className="font-semibold text-ink">{name}</bdi> })}
        </p>
        <Button type="submit" disabled={create.isPending || !text}>
          {t("send")}
        </Button>
      </div>
    </form>
  );
}
