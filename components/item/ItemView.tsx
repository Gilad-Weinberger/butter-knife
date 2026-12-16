"use client";
import { ExternalLink, History, Maximize2, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import Link from "next/link";
import { useState } from "react";
import { courseVars } from "@/components/ui/course-style";
import { InkTag } from "@/components/ui/InkTag";
import { useItem, useKeepAsTask, type ItemKind } from "@/lib/api-client/queries";
import { describeDue, formatDateTime } from "@/lib/format";
import { announce } from "@/lib/stores/toast";
import type { ItemDetail } from "@/shared/contracts/planning";
import { itemIcon } from "@/shared/domain/item-icon";
import { ItemControls } from "./ItemControls";
import { NotesEditor } from "./NotesEditor";
import { SuggestedSlots } from "./SuggestedSlots";

type Tab = "overview" | "notes" | "activity";

/** Assignment / task details: used by the peek panel and the full page. */
export function ItemView({ kind, id, mode, onClose }: { kind: ItemKind; id: string; mode: "peek" | "page"; onClose?: () => void }) {
  const t = useTranslations("item");
  const q = useItem(kind, id);
  const [tab, setTab] = useState<Tab>("overview");

  if (q.isPending) return <div className="m-4 h-64 animate-pulse rounded-tile bg-paper" />;
  if (q.isError)
    return (
      <div className="p-6">
        <p className="font-semibold">{t("notFound")}</p>
        {onClose && (
          <button type="button" onClick={onClose} className="mt-3 rounded-pill bg-paper px-4 py-2 text-meta">
            {t("close")}
          </button>
        )}
      </div>
    );
  const item = q.data;
  const fullHref = `/app/${kind === "assignment" ? "a" : "t"}/${id}`;

  return (
    <div className="flex flex-col">
      <Header item={item} mode={mode} onClose={onClose} fullHref={fullHref} />
      <div role="tablist" aria-label={t("tabs")} className="flex gap-1 border-b border-line px-5">
        {(["overview", "notes", "activity"] as const).map((x) => (
          <button
            key={x}
            role="tab"
            type="button"
            id={`tab-${x}`}
            aria-selected={tab === x}
            aria-controls={`panel-${x}`}
            onClick={() => setTab(x)}
            className="-mb-px border-b-2 border-transparent px-3 py-2 text-meta font-semibold text-muted aria-selected:border-ink aria-selected:text-ink"
          >
            {t(`tab.${x}`)}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="p-5">
        {tab === "overview" && <Overview item={item} />}
        {tab === "notes" && <NotesEditor kind={kind} id={id} />}
        {tab === "activity" && <Activity item={item} />}
      </div>
    </div>
  );
}

function Header({ item, mode, onClose, fullHref }: { item: ItemDetail; mode: "peek" | "page"; onClose?: () => void; fullHref: string }) {
  const t = useTranslations("item");
  const tc = useTranslations("card");
  const locale = useLocale();
  const due = describeDue(item.dueAt, locale);
  const moves = item.versions.filter((v) => v.field === "due_at").length;
  const courseName = item.course ? (locale === "en" && item.course.nameEn ? item.course.nameEn : item.course.nameHe) : tc("personal");
  return (
    <header className="px-5 pt-5 pb-3" style={courseVars(item.course?.colorIndex)}>
      <div className="flex items-center gap-2">
        <span className="course-tint inline-flex items-center gap-1.5 rounded-pill px-2.5 py-1 text-meta font-semibold">
          <span aria-hidden className="size-2 rounded-pill bg-(--c-bar)" />
          {item.course && (
            <span dir="ltr" className="font-mono">
              {item.course.number}
            </span>
          )}
          {courseName}
        </span>
        <span className="rounded-pill bg-paper px-2.5 py-1 text-meta text-muted">{t(`source.${item.source}`)}</span>
        <span className="ms-auto flex gap-1">
          {mode === "peek" && (
            <Link href={fullHref} className="grid size-8 place-items-center rounded-pill text-muted hover:bg-paper" aria-label={t("openFull")} title={`${t("openFull")} (⌘↵)`}>
              <Maximize2 className="size-4" />
            </Link>
          )}
          {onClose && (
            <button type="button" onClick={onClose} className="grid size-8 place-items-center rounded-pill text-muted hover:bg-paper" aria-label={t("close")} title={`${t("close")} (Esc)`}>
              <X className="size-4" />
            </button>
          )}
        </span>
      </div>
      {/* Notion-style page icon above the title (shared/domain/item-icon.ts). */}
      <span aria-hidden className={`mt-3 block leading-none ${mode === "page" ? "text-[3rem]" : "text-[2rem]"}`}>
        {itemIcon(item.id, item.course?.number)}
      </span>
      <h1 className={`mt-2 font-display font-black ${mode === "page" ? "text-display" : "text-title"}`} dir="auto">
        {item.title}
      </h1>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-meta">
        {item.dueAt && (
          <span className={due.tone === "overdue" && item.status !== "submitted" ? "font-bold text-overdue-ink" : "text-muted"}>
            {t("due")} {formatDateTime(item.dueAt, locale)} · {due.tone === "overdue" ? tc("overdue", { when: due.text }) : due.text}
          </span>
        )}
        {item.extended && <InkTag tone="sky">{tc("extended")}</InkTag>}
        {moves > 0 && <InkTag tone="accent">{t("movedTimes", { count: moves })}</InkTag>}
        {item.removed && <InkTag>{tc("removed")}</InkTag>}
      </div>
    </header>
  );
}

function Overview({ item }: { item: ItemDetail }) {
  const t = useTranslations("item");
  const locale = useLocale();
  const keep = useKeepAsTask();
  return (
    <div className="grid gap-6">
      {item.removed && item.kind === "assignment" && (
        <div className="rounded-tile bg-paper p-3 text-meta">
          <p>{t("removedBody")}</p>
          <button
            type="button"
            disabled={keep.isPending}
            onClick={async () => {
              await keep.mutateAsync(item.id);
              announce(t("keptAsTask"));
            }}
            className="mt-2 rounded-pill bg-ink px-3 py-1 font-semibold text-bg"
          >
            {t("keepAsTask")}
          </button>
        </div>
      )}
      <ItemControls item={item} />
      {item.status !== "submitted" && !item.removed && (
        <section aria-labelledby="slots-title">
          <h2 id="slots-title" className="text-meta font-bold tracking-wide text-muted uppercase">
            {t("planIt")}
          </h2>
          <div className="mt-2">
            <SuggestedSlots kind={item.kind} id={item.id} />
          </div>
        </section>
      )}
      {item.blocks.length > 0 && (
        <section aria-labelledby="blocks-title">
          <h2 id="blocks-title" className="text-meta font-bold tracking-wide text-muted uppercase">
            {t("blocks")}
          </h2>
          <ul className="mt-2 grid gap-1">
            {item.blocks.map((b) => (
              <li key={b.id} className={`flex items-center gap-2 rounded-tile bg-paper px-3 py-2 text-meta ${b.done ? "line-through opacity-60" : ""}`}>
                ⏱ {formatDateTime(b.startsAt, locale)}–{new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(b.endsAt))}
                {b.note && <span className="truncate text-muted">· {b.note}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}
      {item.descriptionHtml && (
        <section aria-labelledby="desc-title">
          <h2 id="desc-title" className="text-meta font-bold tracking-wide text-muted uppercase">
            {t("description")}
          </h2>
          {/* Built server-side from plain text: every character is escaped; only <p>, <br> and https links are emitted. */}
          <div className="prose-cfpp mt-2 text-body" dir="auto" dangerouslySetInnerHTML={{ __html: item.descriptionHtml }} />
        </section>
      )}
      {item.url && (
        <a href={item.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-meta font-semibold underline-offset-2 hover:underline">
          <ExternalLink className="size-4" aria-hidden /> {t("openSource")}
        </a>
      )}
      {typeof item.pulse?.usersWithState === "number" && typeof item.pulse.started === "number" && (
        <div className="rounded-tile bg-sky p-3 text-meta text-sky-ink">
          {t("pulse", { started: item.pulse.started as number, total: item.pulse.usersWithState as number })}
        </div>
      )}
    </div>
  );
}

function Activity({ item }: { item: ItemDetail }) {
  const t = useTranslations("item");
  const locale = useLocale();
  if (item.versions.length === 0) return <p className="text-meta text-muted">{t("noActivity")}</p>;
  const value = (field: string, v: string | null) => (v && (field === "due_at" || field === "opens_at") ? formatDateTime(v, locale) : v === null ? "—" : field === "description" ? "" : v);
  return (
    <ol className="grid gap-2">
      {item.versions.map((v, i) => (
        <li key={`${v.detectedAt}-${i}`} className="flex gap-3 rounded-tile bg-paper p-3 text-meta">
          <History className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden />
          <div>
            <p className="font-semibold">{t(`change.${["due_at", "title", "url", "description", "opens_at", "removed"].includes(v.field) ? v.field : "other"}`)}</p>
            {v.field !== "description" && v.field !== "removed" && (
              <p className="text-muted" dir="auto">
                <span className="line-through">{value(v.field, v.oldValue)}</span> → {value(v.field, v.newValue)}
              </p>
            )}
            <p className="text-subtle">{formatDateTime(v.detectedAt, locale)}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
