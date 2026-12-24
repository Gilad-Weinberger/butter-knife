"use client";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { useAdminBugs, useAdminQuestions, useAdminRequests, useQuestionAction, useSetBugStatus, useSetRequestStatus } from "@/lib/api-client/feedback-queries";
import { formatAgo } from "@/lib/format";
import { announce, toastError } from "@/lib/stores/toast";
import { BUG_STATUSES, SETTABLE_STATUSES, type AdminBug, type AdminQuestion, type AdminRequest, type BugStatus, type SettableStatus } from "@/shared/contracts/feedback";
import { localized } from "@/shared/domain/feedback";
import { Gallery } from "./Gallery";
import { QuestionEditor } from "./QuestionEditor";
import { QuestionResultsPanel } from "./ResultBars";
import { Chips, ConfirmButton, DeleteButton, ListState, useErrorText } from "./parts";

/** Admins only (the API answers 404 to anyone else): approve requests, move them along, ask questions. */
export function ManageView() {
  const t = useTranslations("feedback.manage");
  const ts = useTranslations("feedback.status");
  const [status, setStatus] = useState<SettableStatus>("open");
  const waiting = useAdminRequests("pending");
  const others = useAdminRequests(status);
  return (
    <div className="grid grid-cols-1 gap-8">
      <Section id="waiting" title={t("waiting")}>
        <ListState loading={waiting.isPending} failed={waiting.isError && !waiting.data} onRetry={() => void waiting.refetch()} empty={waiting.data?.length ? null : t("noneWaiting")}>
          <ul className="grid grid-cols-1 gap-3">{waiting.data?.map((r) => <AdminCard key={r.id} r={r} />)}</ul>
        </ListState>
      </Section>
      <Bugs />
      <Section id="all-requests" title={t("requests")}>
        <Chips label={t("requests")} value={status} onSelect={setStatus} options={SETTABLE_STATUSES.map((id) => ({ id, label: ts(id) }))} />
        <ListState loading={others.isPending} failed={others.isError && !others.data} onRetry={() => void others.refetch()} empty={others.data?.length ? null : t("none")}>
          <ul className="grid grid-cols-1 gap-3">{others.data?.map((r) => <AdminCard key={r.id} r={r} />)}</ul>
        </ListState>
      </Section>
      <Questions />
    </div>
  );
}

function Section({ id, title, action, children }: { id: string; title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="grid min-w-0 grid-cols-1 gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id={id} className="font-display text-title font-black">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function AdminCard({ r }: { r: AdminRequest }) {
  const t = useTranslations("feedback.manage");
  const ts = useTranslations("feedback.status");
  const locale = useLocale();
  const errorText = useErrorText();
  const set = useSetRequestStatus();
  const change = (status: SettableStatus) => set.mutate({ id: r.id, status }, { onSuccess: () => announce(t("saved")), onError: (e) => toastError(errorText(e)) });
  return (
    <li className="rounded-card bg-surface p-5 shadow-sm">
      <h3 dir="auto" className="text-start font-semibold break-words">
        {r.title}
      </h3>
      {r.body && (
        <p dir="auto" className="mt-1 text-start break-words whitespace-pre-line text-muted">
          {r.body}
        </p>
      )}
      <Gallery images={r.images} />
      <p className="mt-2 text-meta text-muted">
        <bdi>{r.authorName}</bdi> · {formatAgo(r.createdAt, locale)}
        {r.status !== "pending" && ` · ${t("votes", { count: r.votes })}`}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {r.status === "pending" ? (
          <>
            <Button className="h-9 text-meta" disabled={set.isPending} onClick={() => change("open")}>
              {t("approve")}
            </Button>
            <Button variant="secondary" className="h-9 text-meta" disabled={set.isPending} onClick={() => change("hidden")}>
              {t("reject")}
            </Button>
          </>
        ) : (
          <label className="flex items-center gap-2 text-meta font-semibold text-muted">
            {t("status")}
            <select value={r.status} disabled={set.isPending} onChange={(e) => change(e.target.value as SettableStatus)} className="h-9 rounded-input bg-paper px-3 text-ink outline-none focus-visible:shadow-(--focus-ring)">
              {SETTABLE_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {ts(s)}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
    </li>
  );
}

function Bugs() {
  const t = useTranslations("feedback.bug");
  const tf = useTranslations("feedback");
  const [status, setStatus] = useState<BugStatus>("new");
  const list = useAdminBugs(status);
  // A new report or a changed status shifts the pages: the same one can arrive on two of them.
  const items = [...new Map((list.data?.pages ?? []).flatMap((p) => p.items).map((b) => [b.id, b])).values()];
  return (
    <Section id="bugs" title={t("title")}>
      <Chips label={t("title")} value={status} onSelect={setStatus} options={BUG_STATUSES.map((id) => ({ id, label: t(`status.${id}`) }))} />
      <ListState loading={list.isPending} failed={list.isError && !list.data} onRetry={() => void list.refetch()} empty={items.length ? null : t("none")}>
        <ul data-admin-bugs className="grid grid-cols-1 gap-3">
          {items.map((b) => (
            <BugCard key={b.id} b={b} />
          ))}
        </ul>
        {list.hasNextPage && (
          <Button variant="secondary" className="justify-self-center" disabled={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>
            {tf("more")}
          </Button>
        )}
      </ListState>
    </Section>
  );
}

function BugCard({ b }: { b: AdminBug }) {
  const t = useTranslations("feedback.bug");
  const tm = useTranslations("feedback.manage");
  const locale = useLocale();
  const errorText = useErrorText();
  const set = useSetBugStatus();
  return (
    <li className="rounded-card bg-surface p-5 shadow-sm">
      <p dir="auto" className="text-start break-words whitespace-pre-line">
        {b.body}
      </p>
      <Gallery images={b.images} />
      <p className="mt-2 text-meta text-muted">
        <bdi>{b.reporterName}</bdi> · {formatAgo(b.createdAt, locale)}
        {b.page && (
          <>
            {" "}
            · <bdi className="font-mono">{b.page}</bdi>
          </>
        )}
      </p>
      {b.browser && (
        <p dir="ltr" className="mt-1 text-end font-mono text-meta break-words text-subtle ltr:text-start">
          {b.browser}
        </p>
      )}
      <label className="mt-3 flex w-fit items-center gap-2 text-meta font-semibold text-muted">
        {tm("status")}
        <select
          value={b.status}
          disabled={set.isPending}
          onChange={(e) => set.mutate({ id: b.id, status: e.target.value as BugStatus }, { onSuccess: () => announce(tm("saved")), onError: (x) => toastError(errorText(x)) })}
          className="h-9 rounded-input bg-paper px-3 text-ink outline-none focus-visible:shadow-(--focus-ring)"
        >
          {BUG_STATUSES.map((s) => (
            <option key={s} value={s}>
              {t(`status.${s}`)}
            </option>
          ))}
        </select>
      </label>
    </li>
  );
}

function Questions() {
  const t = useTranslations("feedback.manage");
  const list = useAdminQuestions();
  /** "new", a draft's id, or null. */
  const [editing, setEditing] = useState<string | null>(null);
  return (
    <Section id="questions" title={t("questions")} action={editing !== "new" && <Button onClick={() => setEditing("new")}>{t("newQuestion")}</Button>}>
      {editing === "new" && <QuestionEditor question={null} onDone={() => setEditing(null)} />}
      <ListState loading={list.isPending} failed={list.isError && !list.data} onRetry={() => void list.refetch()} empty={list.data?.length || editing === "new" ? null : t("noQuestions")}>
        <ul className="grid grid-cols-1 gap-3">
          {list.data?.map((q) => (
            <li key={q.id}>
              {editing === q.id && q.status === "draft" ? <QuestionEditor question={q} onDone={() => setEditing(null)} /> : <QuestionRow q={q} onEdit={() => setEditing(q.id)} />}
            </li>
          ))}
        </ul>
      </ListState>
    </Section>
  );
}

function QuestionRow({ q, onEdit }: { q: AdminQuestion; onEdit: () => void }) {
  const t = useTranslations("feedback.manage");
  const locale = useLocale();
  const errorText = useErrorText();
  const act = useQuestionAction();
  const [results, setResults] = useState(false);
  const run = (action: "open" | "close" | "delete") => act.mutate({ id: q.id, action }, { onSuccess: () => announce(t("saved")), onError: (e) => toastError(errorText(e)) });
  return (
    <div className="rounded-card bg-surface p-5 shadow-sm">
      <h3 dir="auto" className="text-start font-semibold break-words">
        {localized(q.promptHe, q.promptEn, locale)}
      </h3>
      <p className="mt-1 text-meta text-muted">
        {t(`kind.${q.kind}`)} · {t(`state.${q.status}`)} · {formatAgo(q.closedAt ?? q.openedAt ?? q.createdAt, locale)}
      </p>
      <div className="mt-3 flex flex-wrap items-start gap-2">
        {q.status === "draft" ? (
          <>
            <ConfirmButton label={t("open")} confirm={t("openConfirm")} note={t("openNote")} busy={act.isPending} onConfirm={() => run("open")} />
            <Button variant="secondary" className="h-9 text-meta" onClick={onEdit}>
              {t("edit")}
            </Button>
            <DeleteButton label={t("deleteDraft")} subject={localized(q.promptHe, q.promptEn, locale)} confirm={t("deleteDraftConfirm")} busy={act.isPending} onConfirm={() => run("delete")} />
          </>
        ) : (
          <>
            <Button variant="secondary" className="h-9 text-meta" aria-expanded={results} onClick={() => setResults(!results)}>
              {t(results ? "hideResults" : "results")}
            </Button>
            {q.status === "open" && <ConfirmButton danger label={t("close")} confirm={t("closeConfirm")} note={t("closeNote")} busy={act.isPending} onConfirm={() => run("close")} />}
          </>
        )}
      </div>
      {results && <QuestionResultsPanel q={q} />}
    </div>
  );
}
