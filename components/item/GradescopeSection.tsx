"use client";
import { Check, Circle, ExternalLink } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useItems, useMe, usePartOf } from "@/lib/api-client/queries";
import { formatDateTime } from "@/lib/format";
import { toastError } from "@/lib/stores/toast";
import type { ItemDetail } from "@/shared/contracts/planning";
import { joinSettings } from "@/shared/domain/item-parts";

const small = "rounded-pill px-3 py-1 text-meta font-semibold text-muted hover:bg-paper hover:text-ink disabled:opacity-50 focus-visible:shadow-(--focus-ring) focus-visible:outline-none";

/** A card's Gradescope parts, each with its link. */
export function GradescopeParts({ item }: { item: ItemDetail }) {
  const t = useTranslations("item.gradescope");
  const locale = useLocale();
  const move = usePartOf();
  const moodleDiffers = item.source === "moodle" && item.canonicalDueAt && item.dueAt && Date.parse(item.canonicalDueAt) !== Date.parse(item.dueAt);
  return (
    <div className="grid gap-2">
      <ul className="grid gap-1">
        {item.parts.map((p) => (
          <li key={p.id} className="flex items-center gap-2 rounded-tile bg-paper px-3 py-2">
            {p.submitted ? <Check aria-hidden className="size-4 shrink-0 text-pickle" /> : <Circle aria-hidden className="size-4 shrink-0 text-subtle" />}
            <div className="min-w-0 flex-1">
              {p.url ? (
                <a href={p.url} target="_blank" rel="noopener noreferrer" className="inline-flex max-w-full items-center gap-1.5 font-semibold hover:underline" dir="auto">
                  <span className="truncate">{p.title}</span>
                  <ExternalLink aria-hidden className="size-3.5 shrink-0 text-muted" />
                </a>
              ) : (
                <span dir="auto">{p.title}</span>
              )}
              <p className="text-meta text-muted">
                {t(p.submitted ? "submitted" : "notSubmitted")}
                {/* The questions of a homework share its deadline: say it only when one doesn't. */}
                {item.dueAt && Date.parse(p.dueAt) !== Date.parse(item.dueAt) && ` · ${formatDateTime(p.dueAt, locale)}`}
              </p>
            </div>
            <button
              type="button"
              disabled={move.isPending}
              aria-label={t("separateOne", { title: p.title })}
              onClick={() => move.mutate({ id: p.id, baseId: null }, { onError: () => toastError(t("failed")) })}
              className={`${small} hover:bg-surface`}
            >
              {t("separate")}
            </button>
          </li>
        ))}
      </ul>
      {moodleDiffers && <p className="text-meta text-muted">{t("moodleDue", { when: formatDateTime(item.canonicalDueAt!, locale) })}</p>}
    </div>
  );
}

/** A Gradescope assignment: the card it belongs to, or ways to put it in one. */
export function GradescopePartOf({ item }: { item: ItemDetail }) {
  const t = useTranslations("item.gradescope");
  const items = useItems();
  const me = useMe();
  const move = usePartOf();
  const set = (baseId: string | null) => move.mutate({ id: item.id, baseId }, { onError: () => toastError(t("failed")) });
  if (item.partOf) {
    return (
      <div className="flex flex-wrap items-center gap-2 text-meta">
        <span className="min-w-0 flex-1" dir="auto">
          {t("partOf", { title: item.partOf.title })}
        </span>
        <button type="button" disabled={move.isPending} onClick={() => set(null)} className={small}>
          {t("separate")}
        </button>
      </div>
    );
  }
  // With Moodle joining turned off, picking a Moodle homework would change nothing.
  const twins = joinSettings(me.data?.prefs ?? {}).twins;
  const options = (twins ? (items.data?.items ?? []) : []).filter((i) => i.source === "moodle" && !i.removed && i.course?.id === item.course?.id);
  const rejoin = item.separated && (
    <div className="flex flex-wrap items-center gap-2 text-meta">
      <span className="min-w-0 flex-1 text-muted">{t("separated")}</span>
      <button type="button" disabled={move.isPending} onClick={() => set("auto")} className={small}>
        {t("rejoin")}
      </button>
    </div>
  );
  if (options.length === 0) return rejoin || null;
  return (
    <div className="grid gap-3">
      {rejoin}
      <label className="grid gap-1.5 text-meta">
        <span className="text-muted">{t("pick")}</span>
        <select
          value=""
          disabled={move.isPending}
          onChange={(e) => e.target.value && set(e.target.value)}
          className="h-10 max-w-full rounded-input border border-line bg-surface px-3 outline-none focus-visible:shadow-(--focus-ring)"
        >
          <option value="">{t("standalone")}</option>
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.title}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
