"use client";
import { X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useId, useMemo, useRef, useState } from "react";
import { DIALOG } from "@/components/feedback/FeedbackDialog";
import { Button } from "@/components/ui/Button";
import { fileHref, useAssignmentFiles, useChooseFiles, useCourseFiles } from "@/lib/api-client/moodle-queries";
import { formatSize } from "@/lib/format";
import type { AssignmentFile } from "@/shared/contracts/moodle-homework";
import { extensionOf } from "@/shared/domain/file-types";
import { matchesText } from "@/shared/domain/search";

const SHOWN = 5;
const LINK = "rounded-sm font-semibold underline underline-offset-2 hover:text-ink focus-visible:shadow-(--focus-ring) focus-visible:outline-none";

/** The assignment's own files (questions, guidelines) from Moodle. Loaded with the page; a slow Moodle never holds up the popup. */
export function AssignmentFiles({ id }: { id: string }) {
  const t = useTranslations("files");
  const tc = useTranslations("common");
  const q = useAssignmentFiles(id);
  const [all, setAll] = useState(false);

  if (!q.data && !q.failed)
    return (
      <p role="status" className="text-meta text-muted">
        {t("loading")}
      </p>
    );
  if (!q.data)
    return (
      <p className="flex flex-wrap items-center gap-x-2 text-meta text-muted">
        {t("failed")}
        <button type="button" disabled={q.isFetching} onClick={() => void q.refetch()} className={LINK}>
          {tc("retry")}
        </button>
      </p>
    );
  const { files, courseUrl, available, chosen } = q.data;
  if (!available) return <p className="text-meta text-muted">{t("none")}</p>;
  const shown = all ? files : files.slice(0, SHOWN);

  return (
    <div className="grid gap-1.5">
      {files.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label={t("title")}>
          {shown.map((f) => (
            <li key={f.key} className="max-w-full min-w-0">
              <Chip id={id} file={f} />
            </li>
          ))}
          {files.length > shown.length && (
            <li>
              <button type="button" onClick={() => setAll(true)} aria-label={t("more", { count: files.length - shown.length })} className="h-9 rounded-pill bg-paper px-3 text-meta font-semibold hover:bg-line">
                <bdi dir="ltr">+{files.length - shown.length}</bdi>
              </button>
            </li>
          )}
        </ul>
      )}
      {!files.some((f) => f.origin === "attached") && (
        <div className="flex flex-wrap items-center gap-x-2 text-meta text-muted">
          {files.length === 0 ? t("none") : t(chosen ? "chosen" : "found")}
          <Chooser id={id} label={files.length === 0 ? t("choose") : t(chosen ? "change" : "notThis")} current={chosen} />
          {files.length === 0 && courseUrl && (
            <a href={courseUrl} target="_blank" rel="noopener noreferrer" className={LINK}>
              {t("coursePage")}
            </a>
          )}
        </div>
      )}
    </div>
  );
}

/** A PDF opens in a new tab, other types are downloaded. A plain link, so no popup blocker minds it. */
function Chip({ id, file }: { id: string; file: AssignmentFile }) {
  const locale = useLocale();
  const ext = extensionOf(file.name);
  return (
    <a
      href={fileHref(id, file.key)}
      target="_blank"
      rel="noopener noreferrer"
      title={file.size > 0 ? `${file.name} (${formatSize(file.size, locale)})` : file.name}
      className="flex h-9 max-w-full min-w-0 items-center gap-2 rounded-pill bg-paper ps-1.5 pe-3 text-meta font-semibold hover:bg-line focus-visible:shadow-(--focus-ring) focus-visible:outline-none"
    >
      {ext && (
        <span dir="ltr" className="shrink-0 rounded-pill bg-surface px-2 py-0.5 text-meta font-bold text-muted uppercase">
          {ext.slice(1)}
        </span>
      )}
      <span dir="auto" className="max-w-56 truncate">
        {ext ? file.name.slice(0, -ext.length) : file.name}
      </span>
    </a>
  );
}

/** Lets the student say which file it is. Remembered for them only. */
function Chooser({ id, label, current }: { id: string; label: string; current: readonly number[] | null }) {
  const t = useTranslations("files");
  const tc = useTranslations("common");
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<number | null>(null); // 0: none of these
  const q = useCourseFiles(id, open);
  const save = useChooseFiles(id);
  const items = q.data?.items;

  const sections = useMemo(() => {
    const out: Array<{ name: string; items: NonNullable<typeof items> }> = [];
    for (const i of items ?? []) {
      if (query.trim() && !matchesText({ title: `${i.name} ${i.section}`, course: null }, query)) continue;
      if (out.at(-1)?.name !== i.section) out.push({ name: i.section, items: [] });
      out.at(-1)!.items.push(i);
    }
    return out;
  }, [items, query]);

  const radio = (value: number, name: string, extra?: string) => (
    <label key={value} className="flex cursor-pointer items-center gap-3 rounded-tile px-2 py-1.5 hover:bg-paper">
      <input type="radio" name={titleId} checked={picked === value} onChange={() => setPicked(value)} className="size-4 shrink-0 accent-(--accent)" />
      <span dir="auto" className="min-w-0 flex-1 break-words">
        {name}
      </span>
      {extra && <span className="shrink-0 text-meta text-muted">{extra}</span>}
    </label>
  );

  return (
    <>
      <button
        type="button"
        className={LINK}
        onClick={() => {
          setPicked(current ? (current[0] ?? 0) : null);
          setQuery("");
          save.reset();
          setOpen(true);
          dialog.current?.showModal();
        }}
      >
        {label}
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        onClose={() => setOpen(false)}
        // The popup underneath listens for Esc and Tab too.
        onKeyDown={(e) => e.stopPropagation()}
        onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}
        className={DIALOG}
      >
        <form
          className="grid gap-3 p-6"
          onSubmit={(e) => {
            e.preventDefault();
            if (picked !== null) save.mutate(picked === 0 ? [] : [picked], { onSuccess: () => dialog.current?.close() });
          }}
        >
          <div className="flex items-center justify-between gap-3">
            <h2 id={titleId} className="font-display text-title font-black">
              {t("chooseTitle")}
            </h2>
            <button type="button" aria-label={tc("close")} onClick={() => dialog.current?.close()} className="grid size-9 place-items-center rounded-pill text-muted hover:bg-paper">
              <X aria-hidden className="size-5" />
            </button>
          </div>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label={t("search")}
            placeholder={t("search")}
            dir="auto"
            className="h-10 rounded-input bg-paper px-3 outline-none focus:shadow-(--focus-ring)"
          />
          <div role="radiogroup" aria-labelledby={titleId} className="-mx-2 grid max-h-[45dvh] content-start gap-1 overflow-y-auto px-2">
            {q.isPending && <p className="py-6 text-center text-muted">{tc("loading")}</p>}
            {q.isError && (
              <p role="alert" className="py-4 text-center text-meta text-overdue-ink">
                {t("failed")}{" "}
                <button type="button" onClick={() => void q.refetch()} className={LINK}>
                  {tc("retry")}
                </button>
              </p>
            )}
            {q.data && sections.length === 0 && <p className="py-4 text-center text-muted">{t(query.trim() ? "noMatch" : "courseEmpty")}</p>}
            {sections.map((s, n) => (
              <fieldset key={`${n}-${s.name}`}>
                <legend dir="auto" className="px-2 pt-2 pb-1 text-meta font-bold text-muted">
                  {s.name}
                </legend>
                {s.items.map((i) => radio(i.id, i.name, i.folder ? t("folder") : undefined))}
              </fieldset>
            ))}
          </div>
          {q.data && <div className="border-t border-line pt-2">{radio(0, t("noneOfThese"))}</div>}
          {save.isError && (
            <p role="alert" className="rounded-tile bg-overdue-tint p-3 text-meta text-overdue-ink">
              {t("saveFailed")}
            </p>
          )}
          <Button type="submit" className="justify-self-end" disabled={picked === null || save.isPending || !q.data}>
            {t("save")}
          </Button>
        </form>
      </dialog>
    </>
  );
}
