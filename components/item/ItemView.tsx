"use client";
import { ChevronDown, ExternalLink, History, Maximize2, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { courseVars } from "@/components/ui/course-style";
import { InkTag } from "@/components/ui/InkTag";
import { useItem, useKeepAsTask, type ItemKind } from "@/lib/api-client/queries";
import { describeDue, formatDateTime } from "@/lib/format";
import { announce } from "@/lib/stores/toast";
import type { ItemDetail } from "@/shared/contracts/planning";
import { itemIcon } from "@/shared/domain/item-icon";
import { isNamedSite, primaryLink } from "@/shared/domain/item-link";
import { isOpen } from "@/shared/domain/status";
import { GradescopePartOf, GradescopeParts } from "./GradescopeSection";
import { EstimateControl, StatusControl } from "./ItemControls";
import { SuggestedSlots } from "./SuggestedSlots";
import { useOpenLink } from "./use-open-link";

const SECTION_TITLE = "text-meta font-bold tracking-wide text-muted uppercase";

/**
 * Assignment / task details: used by the peek panel and the full page. One scrolling view:
 * header, properties (due, status, estimate), description, planning, then the change history.
 */
export function ItemView({ kind, id, mode, onClose }: { kind: ItemKind; id: string; mode: "peek" | "page"; onClose?: () => void }) {
  const t = useTranslations("item");
  const q = useItem(kind, id);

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
  const planning = (isOpen(item.status) && !item.removed) || item.blocks.length > 0;

  return (
    <div className="flex flex-col" style={courseVars(item.course?.colorIndex)}>
      <TopBar item={item} mode={mode} onClose={onClose} fullHref={fullHref} />
      <div className={`grid gap-6 px-5 pb-6 ${mode === "page" ? "sm:px-8" : ""}`}>
        <TitleBlock item={item} mode={mode} />
        {item.removed && item.kind === "assignment" && <RemovedBanner item={item} />}
        <Properties item={item} />
        {item.parts.length > 0 && (
          <Section id="parts" title={t("source.gradescope")}>
            <GradescopeParts item={item} />
          </Section>
        )}
        {item.source === "gradescope" && !item.removed && <GradescopePartOf item={item} />}
        {item.descriptionHtml && (
          <Section id="desc" title={t("description")}>
            <Description html={item.descriptionHtml} />
          </Section>
        )}
        {planning && (
          <Section id="plan" title={t("planIt")}>
            <div className="grid gap-3">
              {item.blocks.length > 0 && <Blocks item={item} />}
              {isOpen(item.status) && !item.removed && <SuggestedSlots kind={item.kind} id={item.id} />}
            </div>
          </Section>
        )}
        {typeof item.pulse?.usersWithState === "number" && typeof item.pulse.started === "number" && (
          <div className="rounded-tile bg-sky p-3 text-meta text-sky-ink">{t("pulse", { started: item.pulse.started as number, total: item.pulse.usersWithState as number })}</div>
        )}
        {item.versions.length > 0 && <Activity item={item} />}
      </div>
    </div>
  );
}

/** Course and source chips with the actions. Sticky in the peek so close / expand stay reachable while scrolling. */
function TopBar({ item, mode, onClose, fullHref }: { item: ItemDetail; mode: "peek" | "page"; onClose?: () => void; fullHref: string }) {
  const t = useTranslations("item");
  const tc = useTranslations("card");
  const locale = useLocale();
  const courseName = item.course ? (locale === "en" && item.course.nameEn ? item.course.nameEn : item.course.nameHe) : tc("personal");
  const link = primaryLink(item);
  const openLink = useOpenLink();
  const iconBtn = "grid size-8 shrink-0 place-items-center rounded-pill text-muted hover:bg-paper hover:text-ink focus-visible:shadow-(--focus-ring) focus-visible:outline-none";
  return (
    <div className={`flex items-center gap-2 px-5 pt-4 pb-2 ${mode === "peek" ? "sticky top-0 z-10 bg-surface" : "sm:px-8"}`}>
      <span className="course-tint inline-flex min-w-0 items-center gap-1.5 rounded-pill px-2.5 py-1 text-meta font-semibold">
        <span aria-hidden className="size-2 shrink-0 rounded-pill bg-(--c-bar)" />
        {item.course && (
          <span dir="ltr" className="font-mono">
            {item.course.number}
          </span>
        )}
        <span className="truncate">{courseName}</span>
      </span>
      <span className="shrink-0 rounded-pill bg-paper px-2.5 py-1 text-meta text-muted">{t(`source.${item.source}`)}</span>
      <span className="ms-auto flex gap-0.5">
        {link && (
          <a href={link.url} onClick={(e) => openLink(e, link, item.title)} target="_blank" rel="noopener noreferrer" className={iconBtn} aria-label={openLabel(t, item)} title={openLabel(t, item)}>
            <ExternalLink className="size-4" />
          </a>
        )}
        {mode === "peek" && (
          <Link href={fullHref} className={iconBtn} aria-label={t("openFull")} title={`${t("openFull")} (⌘↵)`}>
            <Maximize2 className="size-4" />
          </Link>
        )}
        {onClose && (
          <button type="button" onClick={onClose} className={iconBtn} aria-label={t("close")} title={`${t("close")} (Esc)`}>
            <X className="size-4" />
          </button>
        )}
      </span>
    </div>
  );
}

/** "Open in Moodle / grades.cs / WeBWorK", or a plain "Open link" for other sources. */
function openLabel(t: ReturnType<typeof useTranslations<"item">>, item: ItemDetail): string {
  const site = primaryLink(item)?.site ?? "";
  return isNamedSite(site) ? t("openSource", { site: t(`source.${site}`) }) : t("openLink");
}

function TitleBlock({ item, mode }: { item: ItemDetail; mode: "peek" | "page" }) {
  const t = useTranslations("item");
  const link = primaryLink(item);
  const openLink = useOpenLink();
  return (
    <div className="flex items-start gap-3 pt-2">
      {/* Notion-style page icon beside the title (shared/domain/item-icon.ts). */}
      <span aria-hidden className={`shrink-0 leading-none ${mode === "page" ? "text-[2.5rem]" : "text-[1.75rem]"}`}>
        {itemIcon(item.id, item.course?.number)}
      </span>
      <h1 className={`min-w-0 font-display font-black ${mode === "page" ? "text-display" : "text-title"}`} dir="auto">
        {link ? (
          // The title opens the assignment's own page (Moodle, grades.cs or WeBWorK) in a new tab.
          <a
            href={link.url}
            onClick={(e) => openLink(e, link, item.title)}
            target="_blank"
            rel="noopener noreferrer"
            title={openLabel(t, item)}
            className="rounded-sm decoration-2 underline-offset-4 hover:underline focus-visible:shadow-(--focus-ring) focus-visible:outline-none"
          >
            {item.title}
          </a>
        ) : (
          item.title
        )}
      </h1>
    </div>
  );
}

/** Key / value rows: when it's due, where it stands, how long it takes. */
function Properties({ item }: { item: ItemDetail }) {
  const t = useTranslations("item");
  const tc = useTranslations("card");
  const locale = useLocale();
  const due = describeDue(item.dueAt, locale);
  const moves = item.versions.filter((v) => v.field === "due_at").length;
  const overdue = due.tone === "overdue" && isOpen(item.status);
  const tags = moves > 0 || item.removed;
  return (
    <dl className="grid grid-cols-[minmax(4.5rem,auto)_1fr] items-start gap-x-4 gap-y-3.5 rounded-tile bg-paper/60 p-4">
      {(item.dueAt || tags) && (
        <>
          <dt className="pt-0.5 text-meta font-semibold text-muted">{t("due")}</dt>
          <dd className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-meta">
            {item.dueAt && (
              <>
                <time dateTime={item.dueAt} className="font-semibold">
                  {formatDateTime(item.dueAt, locale)}
                </time>
                <span className={overdue ? "font-bold text-overdue-ink" : due.tone === "soon" ? "font-semibold text-ink" : "text-muted"}>
                  {due.tone === "overdue" ? tc("overdue", { when: due.text }) : due.text}
                </span>
              </>
            )}
            {moves > 0 && <InkTag tone="accent">{t("movedTimes", { count: moves })}</InkTag>}
            {item.removed && <InkTag>{tc("removed")}</InkTag>}
          </dd>
        </>
      )}
      <dt className="pt-1.5 text-meta font-semibold text-muted">{t("status")}</dt>
      <dd className="min-w-0">
        <StatusControl item={item} />
      </dd>
      <dt className="pt-1.5 text-meta font-semibold text-muted">
        <label htmlFor={`est-${item.id}`}>{t("estimate")}</label>
      </dt>
      <dd className="min-w-0">
        <EstimateControl item={item} />
      </dd>
    </dl>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className={SECTION_TITLE}>
        {title}
      </h2>
      <div className="mt-2">{children}</div>
    </section>
  );
}

/** The description, clamped to a few lines with show more / less when it's long. */
function Description({ html }: { html: string }) {
  const t = useTranslations("item");
  const ref = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [overflows, setOverflows] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setOverflows(el.scrollHeight > el.clientHeight + 1);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [html]);
  return (
    <div>
      {/* Built server-side from plain text: every character is escaped; only <p>, <br> and https links are emitted. */}
      <div ref={ref} className={`prose-cfpp text-body ${expanded ? "" : "line-clamp-8"}`} dir="auto" dangerouslySetInnerHTML={{ __html: html }} />
      {(overflows || expanded) && (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((e) => !e)}
          className="mt-1.5 inline-flex items-center gap-1 rounded-pill text-meta font-semibold text-muted hover:text-ink focus-visible:shadow-(--focus-ring) focus-visible:outline-none"
        >
          {expanded ? t("showLess") : t("showMore")}
          <ChevronDown aria-hidden className={`size-3.5 transition-transform ${expanded ? "rotate-180" : ""}`} />
        </button>
      )}
    </div>
  );
}

function Blocks({ item }: { item: ItemDetail }) {
  const t = useTranslations("item");
  const locale = useLocale();
  const time = new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", hour12: false });
  return (
    <div>
      <p className="text-meta font-semibold text-muted">{t("blocks")}</p>
      <ul className="mt-1.5 grid gap-1">
        {item.blocks.map((b) => (
          <li key={b.id} className={`flex items-center gap-2 rounded-tile bg-paper px-3 py-2 text-meta ${b.done ? "line-through opacity-60" : ""}`}>
            <span aria-hidden className="size-2 shrink-0 rounded-pill bg-(--c-bar)" />
            <span>
              {formatDateTime(b.startsAt, locale)}–<bdi dir="ltr">{time.format(new Date(b.endsAt))}</bdi>
            </span>
            {b.note && <span className="truncate text-muted">· {b.note}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}

function RemovedBanner({ item }: { item: ItemDetail }) {
  const t = useTranslations("item");
  const keep = useKeepAsTask();
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-tile bg-paper p-3 text-meta">
      <p className="min-w-0 flex-1">{t("removedBody")}</p>
      <button
        type="button"
        disabled={keep.isPending}
        onClick={async () => {
          await keep.mutateAsync(item.id);
          announce(t("keptAsTask"));
        }}
        className="rounded-pill bg-ink px-3 py-1 font-semibold text-bg"
      >
        {t("keepAsTask")}
      </button>
    </div>
  );
}

/** Change history from the feeds, collapsed by default: rarely needed, but there when a deadline moved. */
function Activity({ item }: { item: ItemDetail }) {
  const t = useTranslations("item");
  const locale = useLocale();
  const value = (field: string, v: string | null) => (v && (field === "due_at" || field === "opens_at") ? formatDateTime(v, locale) : v === null ? "—" : field === "description" ? "" : v);
  return (
    <details className="group border-t border-line pt-4">
      <summary className={`flex cursor-pointer list-none items-center gap-1.5 rounded-pill ${SECTION_TITLE} hover:text-ink focus-visible:shadow-(--focus-ring) focus-visible:outline-none [&::-webkit-details-marker]:hidden`}>
        <History aria-hidden className="size-3.5" />
        {t("history", { count: item.versions.length })}
        <ChevronDown aria-hidden className="size-3.5 transition-transform group-open:rotate-180" />
      </summary>
      <ol className="mt-3 grid gap-2">
        {item.versions.map((v, i) => (
          <li key={`${v.detectedAt}-${i}`} className="rounded-tile bg-paper p-3 text-meta">
            <p className="font-semibold">{t(`change.${["due_at", "title", "url", "description", "opens_at", "removed"].includes(v.field) ? v.field : "other"}`)}</p>
            {v.field !== "description" && v.field !== "removed" && (
              <p className="text-muted" dir="auto">
                <span className="line-through">{value(v.field, v.oldValue)}</span> → {value(v.field, v.newValue)}
              </p>
            )}
            <p className="text-subtle">{formatDateTime(v.detectedAt, locale)}</p>
          </li>
        ))}
      </ol>
    </details>
  );
}
