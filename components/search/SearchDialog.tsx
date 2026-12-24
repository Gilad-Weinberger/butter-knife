"use client";
import { Search } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { StatusPill } from "@/components/ui/StatusPill";
import { courseVars } from "@/components/ui/course-style";
import { useItems } from "@/lib/api-client/queries";
import { describeDue, formatDateTime } from "@/lib/format";
import { useUi } from "@/lib/stores/ui";
import type { Item } from "@/shared/contracts/planning";
import { itemIcon, sourceIcon } from "@/shared/domain/item-icon";
import { normalizeText, searchItems } from "@/shared/domain/search";
import { isOpen } from "@/shared/domain/status";

/** Ctrl/⌘ K: find any assignment or task. The typed words stay in the browser. */
export default function SearchDialog({ onClose }: { onClose: () => void }) {
  const t = useTranslations("search");
  const tc = useTranslations("common");
  const router = useRouter();
  const pathname = usePathname();
  const openPeek = useUi((s) => s.openPeek);
  const items = useItems();
  const listId = useId();
  const [q, setQ] = useState("");
  const [at, setAt] = useState(0);
  const [now] = useState(() => Date.now());
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const pressedOutside = useRef(false);

  const found = searchItems(items.data?.items ?? [], q, now);
  const current = Math.min(at, found.length - 1);
  const typed = normalizeText(q) !== "";

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    input.current?.focus();
    return () => opener?.focus?.({ preventScroll: true });
  }, []);
  useEffect(() => {
    list.current?.querySelector("[aria-selected=true]")?.scrollIntoView({ block: "nearest" });
  }, [current]);

  const choose = (item: Item) => {
    onClose();
    // On the calendar the popup opens over it. Everywhere else, the item's own page.
    if (/^(\/(he|en))?\/app\/?$/.test(pathname)) openPeek({ kind: item.kind, id: item.id });
    else router.push(`/app/${item.kind === "assignment" ? "a" : "t"}/${item.id}`);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return;
    const last = found.length - 1;
    const go = (n: number) => {
      e.preventDefault();
      setAt(Math.max(0, Math.min(n, last)));
    };
    if (e.key === "ArrowDown") go(current >= last ? 0 : current + 1);
    else if (e.key === "ArrowUp") go(current <= 0 ? last : current - 1);
    else if (e.key === "Home") go(0);
    else if (e.key === "End") go(last);
    else if (e.key === "Enter") {
      e.preventDefault();
      const item = found[current];
      if (item) choose(item);
    } else if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    } else if (e.key === "Tab" && !items.isError) e.preventDefault(); // the box is the only stop
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-center bg-ink/30 sm:items-start sm:p-4 sm:pt-[12dvh]"
      onPointerDown={(e) => (pressedOutside.current = e.target === e.currentTarget)}
      onClick={(e) => e.target === e.currentTarget && pressedOutside.current && onClose()}
    >
      <div role="dialog" aria-modal="true" aria-label={t("title")} onKeyDown={onKeyDown} className="peek-in flex h-dvh w-full flex-col overflow-hidden bg-surface shadow-lg sm:h-auto sm:max-h-[70dvh] sm:max-w-xl sm:rounded-card">
        <div className="flex shrink-0 items-center gap-3 border-b border-line px-4">
          <Search aria-hidden className="size-5 shrink-0 text-muted" />
          <input
            ref={input}
            type="text"
            role="combobox"
            aria-expanded={found.length > 0}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={found[current] ? `${listId}-${current}` : undefined}
            aria-label={t("title")}
            placeholder={t("placeholder")}
            autoComplete="off"
            spellCheck={false}
            maxLength={100}
            dir="auto"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setAt(0);
            }}
            className="h-14 min-w-0 flex-1 bg-transparent text-body outline-none focus-visible:shadow-none!"
          />
          <button type="button" tabIndex={-1} onClick={onClose} className="shrink-0 rounded-[6px] bg-paper px-2 py-1 text-meta text-muted hover:text-ink">
            <span className="sr-only">{tc("close")}</span>
            <kbd aria-hidden className="font-mono">
              Esc
            </kbd>
          </button>
        </div>
        <p role="status" className="sr-only">
          {items.data && typed ? t("count", { count: found.length }) : ""}
        </p>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2">
          {items.isError && !items.data ? (
            <div role="alert" className="flex items-center justify-between gap-3 p-4">
              <p className="text-muted">{tc("error")}</p>
              <button type="button" onClick={() => void items.refetch()} className="shrink-0 font-semibold underline">
                {tc("retry")}
              </button>
            </div>
          ) : !items.data ? (
            <div className="m-2 h-24 animate-pulse rounded-tile bg-paper" />
          ) : found.length === 0 ? (
            <p className="p-6 text-center text-muted">{typed ? t("none") : t("start")}</p>
          ) : (
            <>
              {!typed && <p className="px-3 pt-1 pb-2 text-meta font-semibold text-muted">{t("dueSoon")}</p>}
              <ul ref={list} id={listId} role="listbox" aria-label={t("results")}>
                {found.map((item, i) => (
                  <Row key={item.id} id={`${listId}-${i}`} item={item} selected={i === current} onPoint={() => setAt(i)} onChoose={() => choose(item)} />
                ))}
              </ul>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Row({ id, item, selected, onPoint, onChoose }: { id: string; item: Item; selected: boolean; onPoint: () => void; onChoose: () => void }) {
  const tc = useTranslations("card");
  const locale = useLocale();
  const due = describeDue(item.dueAt, locale);
  const open = isOpen(item.status) && !item.removed;
  const course = item.course ? (locale === "en" && item.course.nameEn ? item.course.nameEn : item.course.nameHe) : tc("personal");
  return (
    <li
      id={id}
      role="option"
      aria-selected={selected}
      style={courseVars(item.course?.colorIndex)}
      // Moving, not entering: a list that scrolls under a still pointer must not steal the selection.
      onPointerMove={() => !selected && onPoint()}
      onClick={onChoose}
      className="flex cursor-pointer items-center gap-3 rounded-tile px-3 py-2.5 aria-selected:bg-paper"
    >
      <span aria-hidden className="w-6 shrink-0 text-center text-title leading-none">
        {sourceIcon(item.source) ?? itemIcon(item.id, item.course?.number)}
      </span>
      <span className="min-w-0 flex-1">
        <span className={`block truncate font-semibold ${open ? "" : "text-muted"}`}>
          <bdi>{item.title}</bdi>
        </span>
        <span className="flex min-w-0 items-center gap-1.5 text-meta text-muted">
          <span aria-hidden className="size-2 shrink-0 rounded-pill bg-(--c-bar)" />
          <bdi className="truncate">{course}</bdi>
          {item.dueAt && (
            <span className={`shrink-0 ${open && due.tone === "overdue" ? "font-semibold text-overdue-ink" : ""}`}>
              · {!open ? formatDateTime(item.dueAt, locale) : due.tone === "overdue" ? tc("overdue", { when: due.text }) : due.text}
            </span>
          )}
        </span>
      </span>
      <StatusPill status={item.status} />
    </li>
  );
}
