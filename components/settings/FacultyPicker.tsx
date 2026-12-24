"use client";
import { Check, Search, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { FACULTIES, MAX_FACULTIES, toggleFaculty, type Faculty } from "@/shared/domain/faculty";

/**
 * Up to three faculties: the chosen ones as removable tags, then a searchable list with ticks.
 * `keepOne` (Settings): the last one can't be removed.
 */
export function FacultyPicker({
  value,
  onChange,
  label,
  disabled = false,
  keepOne = false,
  listClassName = "max-h-96",
}: {
  value: readonly Faculty[];
  onChange: (next: Faculty[]) => void;
  label: string;
  disabled?: boolean;
  keepOne?: boolean;
  listClassName?: string;
}) {
  const t = useTranslations("facultyPicker");
  const tf = useTranslations("faculties");
  const [query, setQuery] = useState("");
  const hint = useId();
  const q = query.trim().toLowerCase();
  const list = FACULTIES.filter((f) => f === "other" || !q || tf(f).toLowerCase().includes(q));
  const full = value.length >= MAX_FACULTIES;
  const last = keepOne && value.length === 1;

  return (
    <div>
      <div className="mb-3 flex min-h-9 flex-wrap items-center gap-2">
        {value.length > 0 && (
          <ul aria-label={t("chosen")} className="flex flex-wrap gap-2">
            {value.map((f) => (
              <li key={f} className="flex items-center gap-1 rounded-pill bg-ink py-1 ps-3 pe-1 text-meta font-semibold text-bg">
                {tf(f)}
                <button
                  type="button"
                  disabled={disabled || last}
                  title={last ? t("keepOne") : undefined}
                  aria-label={t("remove", { name: tf(f) })}
                  onClick={() => onChange(toggleFaculty(value, f))}
                  className="grid size-6 place-items-center rounded-pill outline-none hover:bg-bg/20 focus-visible:shadow-(--focus-ring) disabled:opacity-40"
                >
                  <X aria-hidden className="size-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
        <span aria-live="polite" className="tabular ms-auto text-meta text-muted">
          {t("count", { count: value.length, max: MAX_FACULTIES })}
        </span>
      </div>
      <div className="flex items-center gap-2 rounded-input bg-paper px-3 ring-within">
        <Search className="size-4 text-muted" aria-hidden />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("search")}
          aria-label={t("search")}
          autoComplete="off"
          className="h-12 w-full bg-transparent text-body outline-none"
        />
      </div>
      <p id={hint} className={`mt-2 text-meta text-muted ${full || last ? "" : "hidden"}`}>
        {full ? t("full") : t("keepOne")}
      </p>
      <div role="group" aria-label={label} className={`mt-3 grid gap-1.5 overflow-y-auto p-1 ${listClassName}`}>
        {list.map((f) => {
          const on = value.includes(f);
          const locked = on ? last : full;
          return (
            <button
              key={f}
              type="button"
              role="checkbox"
              aria-checked={on}
              aria-describedby={locked ? hint : undefined}
              disabled={disabled || locked}
              onClick={() => onChange(toggleFaculty(value, f))}
              className={`flex min-h-12 items-center justify-between gap-3 rounded-tile border-2 bg-paper px-4 py-2 text-start font-semibold outline-none focus-visible:shadow-(--focus-ring) ${on ? "border-ink" : "border-transparent disabled:opacity-50"}`}
            >
              {tf(f)}
              <span aria-hidden className={`grid size-6 shrink-0 place-items-center rounded-input border-2 ${on ? "border-ink bg-ink text-bg" : "border-(--line-dash)"}`}>
                {on && <Check className="size-4" strokeWidth={3} />}
              </span>
            </button>
          );
        })}
        {list.length === 1 && <p className="px-4 py-2 text-meta text-muted">{t("noResults")}</p>}
      </div>
    </div>
  );
}
