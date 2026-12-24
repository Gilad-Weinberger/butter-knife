"use client";
import { AlignLeft, CalendarClock, ChevronDown, CircleDashed, Clock, ExternalLink, FileText, History, Hourglass, ListChecks, Maximize2, Users, X, type LucideIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { courseVars } from "@/components/ui/course-style";
import { InkTag } from "@/components/ui/InkTag";
import { useCanSubmit, useMoodleConnected } from "@/lib/api-client/moodle-queries";
import { useItem, useKeepAsTask, type ItemKind } from "@/lib/api-client/queries";
import { describeDue, formatDateTime } from "@/lib/format";
import { announce } from "@/lib/stores/toast";
import { useUi } from "@/lib/stores/ui";
import type { ItemDetail } from "@/shared/contracts/planning";
import { itemIcon } from "@/shared/domain/item-icon";
import { isNamedSite, primaryLink } from "@/shared/domain/item-link";
import { isOpen } from "@/shared/domain/status";
import { AssignmentFiles } from "./AssignmentFiles";
import { GradescopePartOf, GradescopeParts } from "./GradescopeSection";
import { EstimateControl, StatusControl } from "./ItemControls";
import { MoodleSubmit } from "./MoodleSubmit";
import { SuggestedSlots } from "./SuggestedSlots";
import { useOpenLink } from "./use-open-link";

const SECTION_TITLE = "text-meta font-bold tracking-wide text-muted uppercase";

/**
 * Assignment / task details: used by the peek popup and the full page. Icon rows between a header
 * and a bottom bar; in the popup only the rows scroll.
 */
export function ItemView({ kind, id, mode, onClose, submit = false }: { kind: ItemKind; id: string; mode: "peek" | "page"; onClose?: () => void; submit?: boolean }) {
  const t = useTranslations("item");
  const q = useItem(kind, id);
  const [submitting, setSubmitting] = useState(submit);
  const connected = useMoodleConnected();

  if (q.isPending) return <div className="m-4 h-64 animate-pulse rounded-tile bg-paper" />;
  // A refresh that fails keeps what is shown: homework may be on its way from here.
  if (!q.data)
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

  const frame = "flex min-h-0 flex-1 flex-col";
  if (submitting)
    return (
      <div className={frame} style={courseVars(item.course?.colorIndex)}>
        <TopBar item={item} mode={mode} onClose={onClose} fullHref={fullHref} />
        <MoodleSubmit item={item} header={<TitleBlock item={item} mode={mode} />} page={mode === "page"} onBack={() => setSubmitting(false)} onClose={onClose} />
      </div>
    );

  return (
    <div className={frame} style={courseVars(item.course?.colorIndex)}>
      <TopBar item={item} mode={mode} onClose={onClose} fullHref={fullHref} />
      <div className={`grid min-h-0 gap-5 px-5 pb-6 ${mode === "page" ? "sm:px-8" : "flex-1 content-start overflow-y-auto overscroll-contain"}`}>
        <TitleBlock item={item} mode={mode} />
        {item.removed && item.kind === "assignment" && <RemovedBanner item={item} />}
        <DueRow item={item} />
        <Row icon={CircleDashed} label={t("status")}>
          <StatusControl item={item} />
        </Row>
        <Row icon={Hourglass} label={t("estimate")}>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <label htmlFor={`est-${item.id}`} className="text-meta font-semibold text-muted">
              {t("estimate")}
            </label>
            <EstimateControl item={item} />
          </div>
        </Row>
        {item.descriptionHtml && (
          <Row icon={AlignLeft} label={t("description")}>
            <Description html={item.descriptionHtml} />
          </Row>
        )}
        {item.source === "moodle" && connected && !item.removed && (
          <Row icon={FileText} label={t("files")}>
            <AssignmentFiles id={item.id} />
          </Row>
        )}
        {item.parts.length > 0 && (
          <Row icon={ListChecks} label={t("source.gradescope")} title>
            <GradescopeParts item={item} />
          </Row>
        )}
        {item.source === "gradescope" && !item.removed && <GradescopePartOf item={item} />}
        {planning && (
          <Row icon={CalendarClock} label={t("planIt")} title>
            <div className="grid gap-3">
              {item.blocks.length > 0 && <Blocks item={item} />}
              {isOpen(item.status) && !item.removed && <SuggestedSlots kind={item.kind} id={item.id} />}
            </div>
          </Row>
        )}
        {typeof item.pulse?.usersWithState === "number" && typeof item.pulse.started === "number" && (
          <Row icon={Users}>
            <p className="rounded-tile bg-sky p-3 text-meta text-sky-ink">{t("pulse", { started: item.pulse.started as number, total: item.pulse.usersWithState as number })}</p>
          </Row>
        )}
        {item.versions.length > 0 && (
          <Row icon={History}>
            <Activity item={item} />
          </Row>
        )}
      </div>
      <BottomBar item={item} mode={mode} onSubmit={() => setSubmitting(true)} />
    </div>
  );
}

/** One line of details: an icon, then the content (Google Calendar's layout). `title` also shows the label. */
function Row({ icon: Icon, label, title = false, children }: { icon: LucideIcon; label?: string; title?: boolean; children: ReactNode }) {
  return (
    <section aria-label={label} className="grid grid-cols-[1.25rem_minmax(0,1fr)] items-start gap-x-4">
      <span title={label} className="flex h-7 items-center justify-center text-muted">
        <Icon aria-hidden className="size-[18px]" />
      </span>
      <div className="flex min-h-7 min-w-0 flex-col justify-center gap-2">
        {title && <h2 className="font-semibold">{label}</h2>}
        {children}
      </div>
    </section>
  );
}

/** The main action, always in reach at the bottom. Personal tasks have none. */
function BottomBar({ item, mode, onSubmit }: { item: ItemDetail; mode: "peek" | "page"; onSubmit: () => void }) {
  const t = useTranslations("item");
  const canSubmit = useCanSubmit(item);
  const link = primaryLink(item);
  const openLink = useOpenLink();
  if (!link && !canSubmit) return null;
  return (
    <div className={`flex shrink-0 justify-end gap-2 border-t border-line bg-surface px-5 py-3 ${mode === "page" ? "sticky bottom-0 rounded-b-card sm:px-8" : ""}`}>
      {canSubmit ? (
        <Button onClick={onSubmit}>{t("submitToMoodle")}</Button>
      ) : (
        link && (
          <a
            href={link.url}
            onClick={(e) => openLink(e, link, item.title)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-10 items-center gap-2 rounded-pill bg-ink px-5 font-semibold text-bg hover:opacity-90 focus-visible:shadow-(--focus-ring) focus-visible:outline-none"
          >
            {openLabel(t, item)} <ExternalLink aria-hidden className="size-4" />
          </a>
        )
      )}
    </div>
  );
}

/** Course and source chips with the actions. */
function TopBar({ item, mode, onClose, fullHref }: { item: ItemDetail; mode: "peek" | "page"; onClose?: () => void; fullHref: string }) {
  const t = useTranslations("item");
  const tc = useTranslations("card");
  const locale = useLocale();
  const courseName = item.course ? (locale === "en" && item.course.nameEn ? item.course.nameEn : item.course.nameHe) : tc("personal");
  const link = primaryLink(item);
  const openLink = useOpenLink();
  // While files are on their way to Moodle, nothing here may take the student away.
  const locked = useUi((s) => s.peekLocked);
  const iconBtn = "grid size-8 shrink-0 place-items-center rounded-pill text-muted hover:bg-paper hover:text-ink focus-visible:shadow-(--focus-ring) focus-visible:outline-none";
  return (
    <div className={`flex items-center gap-2 px-5 pt-4 pb-2 ${mode === "peek" ? "shrink-0" : "sm:px-8"}`}>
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
      <span inert={locked} className={`ms-auto flex gap-0.5 ${locked ? "opacity-40" : ""}`}>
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
export function openLabel(t: ReturnType<typeof useTranslations<"item">>, item: Parameters<typeof primaryLink>[0]): string {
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

/** When it's due, how soon that is, and whether the deadline moved. */
function DueRow({ item }: { item: ItemDetail }) {
  const t = useTranslations("item");
  const tc = useTranslations("card");
  const locale = useLocale();
  const due = describeDue(item.dueAt, locale);
  const moves = item.versions.filter((v) => v.field === "due_at").length;
  const overdue = due.tone === "overdue" && isOpen(item.status);
  if (!item.dueAt && moves === 0 && !item.removed) return null;
  return (
    <Row icon={Clock} label={t("due")}>
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
        {item.dueAt && (
          <>
            <time dateTime={item.dueAt} className="font-semibold">
              {formatDateTime(item.dueAt, locale)}
            </time>
            <span className={`text-meta ${overdue ? "font-bold text-overdue-ink" : due.tone === "soon" ? "font-semibold text-ink" : "text-muted"}`}>
              {due.tone === "overdue" ? tc("overdue", { when: due.text }) : due.text}
            </span>
          </>
        )}
        {moves > 0 && <InkTag tone="accent">{t("movedTimes", { count: moves })}</InkTag>}
        {item.removed && <InkTag>{tc("removed")}</InkTag>}
      </div>
    </Row>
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
    <details className="group">
      <summary className={`flex cursor-pointer list-none items-center gap-1.5 rounded-pill ${SECTION_TITLE} hover:text-ink focus-visible:shadow-(--focus-ring) focus-visible:outline-none [&::-webkit-details-marker]:hidden`}>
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
