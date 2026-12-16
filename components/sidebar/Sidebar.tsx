"use client";
import { AlertTriangle, ChevronDown, Plus, Search, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { AssignmentCard } from "@/components/cards/AssignmentCard";
import { CourseDot } from "@/components/ui/CourseDot";
import { useCreateTask, useFeeds, useItems, useMe } from "@/lib/api-client/queries";
import { useUi, type SidebarFilter } from "@/lib/stores/ui";
import { toastError } from "@/lib/stores/toast";
import type { Item } from "@/shared/contracts/planning";

const FILTERS: SidebarFilter[] = ["all", "dueSoon", "unplanned", "stuck", "done"];
const SOON_MS = 72 * 3600_000;

function matches(item: Item, filter: SidebarFilter, q: string, now: number): boolean {
  if (q) {
    const hay = `${item.title} ${item.course?.nameHe ?? ""} ${item.course?.nameEn ?? ""} ${item.course?.number ?? ""}`.toLowerCase();
    if (!hay.includes(q.toLowerCase())) return false;
  }
  switch (filter) {
    case "all":
      return true;
    case "dueSoon":
      return item.status !== "submitted" && !!item.dueAt && new Date(item.dueAt).getTime() - now < SOON_MS;
    case "unplanned":
      return item.status !== "submitted" && item.plannedMinutes === 0;
    case "stuck":
      return item.status === "stuck";
    case "done":
      return item.status === "submitted";
  }
}

export function Sidebar() {
  const t = useTranslations("sidebar");
  const locale = useLocale();
  const items = useItems();
  const { filter, setFilter, collapsed, toggleGroup } = useUi();
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const searchId = useId();
  const [now] = useState(() => Date.now());

  const all = items.data?.items ?? [];
  const byId = new Map(all.map((i) => [i.id, i]));
  const focus = (items.data?.focus ?? []).map((id) => byId.get(id)).filter((i): i is Item => Boolean(i));
  const visible = all.filter((i) => matches(i, filter, q.trim(), now));
  const open = visible.filter((i) => i.status !== "submitted");
  const done = visible.filter((i) => i.status === "submitted");
  const openCount = all.filter((i) => i.status !== "submitted" && !i.removed).length;

  // Group open items by course, ordered by each group's nearest deadline.
  const groups = new Map<string, { id: string; name: string; number: string | null; color: number | null; items: Item[] }>();
  for (const i of open) {
    const id = i.course?.id ?? "personal";
    if (!groups.has(id)) {
      groups.set(id, {
        id,
        name: i.course ? (locale === "en" && i.course.nameEn ? i.course.nameEn : i.course.nameHe) : t("personal"),
        number: i.course?.number ?? null,
        color: i.course?.colorIndex ?? null,
        items: [],
      });
    }
    groups.get(id)!.items.push(i);
  }
  const ordered = [...groups.values()].sort((a, b) => (a.items[0]?.dueAt ?? "9").localeCompare(b.items[0]?.dueAt ?? "9"));

  return (
    <aside aria-label={t("label")} className="flex h-full min-h-0 flex-col gap-3 overflow-y-auto rounded-card bg-surface p-3 shadow-sm">
      <SetupChecklist />
      <FeedHealthBanner />

      <section aria-labelledby="focus-title" className="rounded-tile bg-paper p-3">
        <h2 id="focus-title" className="font-display text-title font-black tracking-tight uppercase">
          {t("focusTitle")}
        </h2>
        <p className="text-meta text-muted">{t("openCount", { count: openCount })}</p>
        <div className="mt-2 grid gap-2">
          {items.isPending && <SkeletonCards n={2} />}
          {!items.isPending && focus.length === 0 && <p className="py-2 text-meta text-muted">{t("focusEmpty")}</p>}
          {focus.map((i) => (
            <AssignmentCard key={`f-${i.id}`} item={i} />
          ))}
        </div>
      </section>

      <div className="flex flex-wrap gap-1.5" role="toolbar" aria-label={t("filters")}>
        {FILTERS.map((f) => (
          <button
            key={f}
            type="button"
            aria-pressed={filter === f}
            onClick={() => setFilter(f)}
            className="rounded-pill bg-paper px-3 py-1 text-meta font-semibold text-muted aria-pressed:bg-ink aria-pressed:text-bg"
          >
            {t(`filter.${f}`)}
          </button>
        ))}
      </div>

      <div className="flex items-center gap-2 rounded-pill bg-paper px-3 ring-within">
        <Search className="size-4 text-muted" aria-hidden />
        <label htmlFor={searchId} className="sr-only">
          {t("search")}
        </label>
        <input id={searchId} type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("search")} className="h-9 w-full bg-transparent text-body outline-none" />
        {q && (
          <button type="button" onClick={() => setQ("")} aria-label={t("clear")}>
            <X className="size-4 text-muted" />
          </button>
        )}
      </div>

      {adding ? (
        <NewTaskForm onDone={() => setAdding(false)} />
      ) : (
        <button
          type="button"
          data-shortcut="new-task"
          onClick={() => setAdding(true)}
          className="flex h-10 items-center justify-center gap-2 rounded-tile border-[1.5px] border-dashed border-subtle text-meta font-semibold text-muted hover:bg-paper"
        >
          <Plus className="size-4" aria-hidden /> {t("newTask")} <kbd className="rounded bg-paper px-1 font-mono text-[0.625rem]">N</kbd>
        </button>
      )}

      {items.isError && (
        <p role="alert" className="rounded-tile bg-overdue-tint p-3 text-meta text-overdue-ink">
          {t("loadError")}{" "}
          <button type="button" className="underline" onClick={() => items.refetch()}>
            {t("retry")}
          </button>
        </p>
      )}

      {filter !== "done" &&
        ordered.map((g) => {
          const isCollapsed = collapsed[g.id] ?? false;
          return (
            <section key={g.id} aria-labelledby={`g-${g.id}`}>
              <h3 id={`g-${g.id}`}>
                <button
                  type="button"
                  aria-expanded={!isCollapsed}
                  onClick={() => toggleGroup(g.id)}
                  className="flex w-full items-center gap-2 rounded-tile px-1 py-1.5 text-start text-meta font-bold text-muted hover:text-ink"
                >
                  <CourseDot index={g.color} />
                  <span className="flex-1 truncate">{g.name}</span>
                  <span className="font-mono">{g.items.length}</span>
                  <ChevronDown className={`size-4 transition-transform ${isCollapsed ? "-rotate-90 rtl:rotate-90" : ""}`} aria-hidden />
                </button>
              </h3>
              {!isCollapsed && (
                <div className="mt-1 grid gap-2">
                  {g.items.map((i) => (
                    <AssignmentCard key={i.id} item={i} />
                  ))}
                </div>
              )}
            </section>
          );
        })}

      {!items.isPending && open.length === 0 && filter !== "done" && <p className="px-1 py-4 text-center text-meta text-muted">{t(all.length ? "noMatches" : "empty")}</p>}

      {(filter === "done" || filter === "all") && done.length > 0 && (
        <section aria-labelledby="g-done">
          <h3 id="g-done">
            <button
              type="button"
              aria-expanded={filter === "done" || !(collapsed.done ?? true)}
              onClick={() => toggleGroup("done")}
              className="flex w-full items-center gap-2 px-1 py-1.5 text-start text-meta font-bold tracking-wide text-muted uppercase hover:text-ink"
            >
              <span className="flex-1">{t("doneGroup")}</span>
              <span className="font-mono">{done.length}</span>
            </button>
          </h3>
          {(filter === "done" || !(collapsed.done ?? true)) && (
            <div className="mt-1 grid gap-2">
              {done.map((i) => (
                <AssignmentCard key={i.id} item={i} />
              ))}
            </div>
          )}
        </section>
      )}
    </aside>
  );
}

function SkeletonCards({ n }: { n: number }) {
  return (
    <>
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="h-20 animate-pulse rounded-tile bg-surface" />
      ))}
    </>
  );
}

function NewTaskForm({ onDone }: { onDone: () => void }) {
  const t = useTranslations("sidebar");
  const create = useCreateTask();
  const [title, setTitle] = useState("");
  const [due, setDue] = useState("");
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => ref.current?.focus(), []);
  const submit = async () => {
    if (!title.trim()) return;
    try {
      await create.mutateAsync({ title: title.trim(), dueAt: due ? new Date(due).toISOString() : null });
      onDone();
    } catch {
      toastError(t("taskError"));
    }
  };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      onKeyDown={(e) => e.key === "Escape" && onDone()}
      className="grid gap-2 rounded-tile bg-paper p-3"
    >
      <input ref={ref} value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t("taskTitle")} aria-label={t("taskTitle")} maxLength={200} dir="auto" className="h-9 rounded-input bg-surface px-3 outline-none focus:shadow-(--focus-ring)" />
      <label className="flex items-center gap-2 text-meta text-muted">
        {t("taskDue")}
        <input type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} className="h-8 flex-1 rounded-input bg-surface px-2 text-ink" />
      </label>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onDone} className="rounded-pill px-3 py-1 text-meta text-muted hover:bg-surface">
          {t("cancel")}
        </button>
        <button type="submit" disabled={!title.trim() || create.isPending} className="rounded-pill bg-ink px-3 py-1 text-meta font-semibold text-bg disabled:opacity-50">
          {t("add")}
        </button>
      </div>
    </form>
  );
}

function SetupChecklist() {
  const t = useTranslations("sidebar");
  const me = useMe();
  const feeds = useFeeds();
  if (!me.data || !feeds.data || me.data.prefs.dismissedSetupChecklist) return null;
  const has = (k: string) => feeds.data.some((f) => f.kind === k);
  const steps = [
    { id: "moodle", done: has("moodle") },
    { id: "cheesefork", done: has("cheesefork") },
  ];
  if (steps.every((s) => s.done)) return null;
  return (
    <section aria-labelledby="setup-title" className="rounded-tile bg-sky p-3 text-sky-ink">
      <h2 id="setup-title" className="text-meta font-bold uppercase">
        {t("setupTitle")}
      </h2>
      <ul className="mt-2 grid gap-1">
        {steps.map((s) => (
          <li key={s.id}>
            {s.done ? (
              <span className="text-meta line-through opacity-70">✓ {t(`setup.${s.id}`)}</span>
            ) : (
              <Link href={`/app/onboarding/${s.id}`} className="text-meta font-semibold underline-offset-2 hover:underline">
                ○ {t(`setup.${s.id}`)}
              </Link>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function FeedHealthBanner() {
  const t = useTranslations("sidebar");
  const feeds = useFeeds();
  const bad = (feeds.data ?? []).filter((f) => f.status === "broken" || f.status === "expired" || f.status === "degraded");
  if (bad.length === 0) return null;
  const broken = bad.some((f) => f.status !== "degraded");
  return (
    <div role="alert" className="flex items-start gap-2 rounded-tile bg-overdue-tint p-3 text-meta text-overdue-ink">
      <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
      <p>
        {broken ? t("feedBroken") : t("feedDegraded")}{" "}
        <Link href="/app/settings#feeds" className="font-bold underline">
          {t("fixFeed")}
        </Link>
      </p>
    </div>
  );
}
