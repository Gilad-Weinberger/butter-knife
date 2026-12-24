"use client";
import { Bell, Bug, CalendarClock, Lightbulb, MessageCircleQuestion } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import Link from "next/link";
import { NotifyDot } from "@/components/ui/NotifyDot";
import { useMarkRead, useNotifications } from "@/lib/api-client/feedback-queries";
import { formatAgo, formatDateTime } from "@/lib/format";
import { localized } from "@/shared/domain/feedback";
import type { Notification } from "@/shared/contracts/notifications";
import { useDetailsMenu } from "./use-details-menu";

const ICONS = { deadline_moved: CalendarClock, request_status: Lightbulb, bug_status: Bug, question: MessageCircleQuestion } as const;
const hrefOf = (n: Notification) => (n.kind === "deadline_moved" ? `/app/a/${n.assignmentId}` : "/app/feedback");

export function NotificationsBell() {
  const t = useTranslations("notifications");
  const tc = useTranslations("common");
  const menu = useDetailsMenu();
  const list = useNotifications();
  const read = useMarkRead();
  const items = list.data?.items ?? [];
  const unread = list.data?.unread ?? 0;

  return (
    <details ref={menu} className="group me-1 sm:relative sm:me-3">
      <summary className="relative grid size-9 cursor-pointer list-none place-items-center rounded-full border border-line text-muted outline-none group-open:bg-paper group-open:text-ink hover:bg-paper hover:text-ink focus-visible:shadow-(--focus-ring)">
        <span className="relative">
          <Bell aria-hidden className="size-5" />
          {unread > 0 && <NotifyDot label={t("unread", { count: unread })} />}
        </span>
        <span className="sr-only">{t("title")}</span>
      </summary>
      {/* On phones the bell isn't at the edge of the screen, so the popup spans the screen instead of hanging from it. */}
      <div className="fixed inset-x-3 top-18 z-40 overflow-hidden rounded-tile border border-line bg-surface shadow-md sm:absolute sm:inset-x-auto sm:end-0 sm:top-full sm:mt-2 sm:w-88">
        <div className="flex min-h-12 items-center justify-between gap-3 border-b border-line px-4 py-2">
          <h2 className="font-display text-body font-black">{t("title")}</h2>
          {unread > 0 && (
            <button type="button" onClick={() => read.mutate({ upToId: Math.max(...items.map((n) => n.id)) })} className="rounded-pill px-2 py-1 text-meta font-semibold text-accent-ink hover:bg-paper">
              {t("markAll")}
            </button>
          )}
        </div>
        {list.isError && !list.data ? (
          <div role="alert" className="flex items-center justify-between gap-3 p-4">
            <p className="text-muted">{tc("error")}</p>
            <button type="button" onClick={() => void list.refetch()} className="shrink-0 font-semibold underline">
              {tc("retry")}
            </button>
          </div>
        ) : !list.data ? (
          <div className="m-4 h-12 animate-pulse rounded-input bg-paper" />
        ) : items.length === 0 ? (
          <p className="p-6 text-center text-muted">{t("empty")}</p>
        ) : (
          <ul className="cfpp-scroll max-h-[60dvh] divide-y divide-line overflow-y-auto">
            {items.map((n) => (
              <Row
                key={n.id}
                n={n}
                onOpen={() => {
                  if (!n.read) read.mutate({ ids: [n.id] });
                  menu.current?.removeAttribute("open");
                }}
              />
            ))}
          </ul>
        )}
      </div>
    </details>
  );
}

function Row({ n, onOpen }: { n: Notification; onOpen: () => void }) {
  const t = useTranslations("notifications");
  const locale = useLocale();
  const Icon = ICONS[n.kind];
  const subject = n.kind === "question" ? localized(n.promptHe, n.promptEn, locale) : n.title;
  const title = () => <bdi className="font-semibold">{subject}</bdi>;
  return (
    <li>
      <Link href={hrefOf(n)} onClick={onOpen} className="flex items-start gap-3 px-4 py-3 outline-none hover:bg-paper focus-visible:bg-paper">
        <Icon aria-hidden className="mt-0.5 size-5 shrink-0 text-muted" />
        <span className="min-w-0 flex-1">
          <span className="block break-words">
            {n.kind === "deadline_moved" && t.rich("deadlineMoved", { title, date: formatDateTime(n.to, locale) })}
            {n.kind === "request_status" && t.rich(`request.${n.status}`, { title })}
            {n.kind === "bug_status" && t.rich(`bug.${n.status}`, { title })}
            {n.kind === "question" && t.rich("question", { title })}
          </span>
          <span className="mt-0.5 block text-meta text-muted">
            {n.kind === "deadline_moved" && (
              <>
                <bdi>{localized(n.courseNameHe, n.courseNameEn, locale)}</bdi> ·{" "}
              </>
            )}
            {formatAgo(n.createdAt, locale)}
          </span>
        </span>
        {!n.read && (
          <span className="mt-2 size-2 shrink-0 rounded-full bg-accent">
            <span className="sr-only">{t("new")}</span>
          </span>
        )}
      </Link>
    </li>
  );
}
