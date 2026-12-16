"use client";
import { Plus, Search, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useDeferredValue, useId, useState } from "react";
import { CourseDot } from "@/components/ui/CourseDot";
import { useCourseSearch } from "@/lib/api-client/queries";
import type { Course } from "@/shared/contracts/courses";

export interface DraftCourse {
  course: Course;
  colorIndex: number;
  source: string;
  on: boolean;
}

/** A course list with on/off switches and a catalog search to add more (onboarding and settings). */
export function CourseListEditor({
  semester,
  draft,
  onChange,
}: {
  semester: string;
  draft: DraftCourse[];
  onChange: (next: DraftCourse[]) => void;
}) {
  const t = useTranslations("courses");
  const locale = useLocale();
  const searchId = useId();
  const [q, setQ] = useState("");
  const deferred = useDeferredValue(q);
  const results = useCourseSearch(semester, deferred);
  const have = new Set(draft.map((d) => d.course.id));
  const name = (c: Course) => (locale === "en" && c.nameEn ? c.nameEn : c.nameHe);

  return (
    <div>
      {draft.length === 0 ? (
        <p className="rounded-tile bg-paper p-4 text-muted">{t("none")}</p>
      ) : (
        <ul className="grid gap-1.5">
          {draft.map((d) => (
            <li key={d.course.id}>
              <label className="flex cursor-pointer items-center gap-3 rounded-tile bg-paper px-4 py-3 has-[:checked]:bg-surface has-[:checked]:shadow-sm">
                <input
                  type="checkbox"
                  checked={d.on}
                  onChange={(e) => onChange(draft.map((x) => (x.course.id === d.course.id ? { ...x, on: e.target.checked } : x)))}
                  className="size-4 accent-(--ink)"
                />
                <CourseDot index={d.colorIndex} />
                <span className="flex-1">
                  <span className="block font-semibold">{name(d.course)}</span>
                  <span className="block text-meta text-muted">
                    <span dir="ltr" className="font-mono">
                      {d.course.number}
                    </span>
                    {" · "}
                    {t(`source.${d.source}`)}
                    {d.course.origin === "feed" && ` · ${t("notInCatalog")}`}
                  </span>
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}

      <label htmlFor={searchId} className="mt-6 block text-meta font-semibold text-muted">
        {t("addLabel")}
      </label>
      <div className="mt-1 flex items-center gap-2 rounded-input bg-paper px-3 ring-within">
        <Search className="size-4 text-muted" aria-hidden />
        <input
          id={searchId}
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t("searchPlaceholder")}
          className="h-11 w-full bg-transparent outline-none"
          autoComplete="off"
        />
        {q && (
          <button type="button" onClick={() => setQ("")} aria-label={t("clear")} className="text-muted">
            <X className="size-4" />
          </button>
        )}
      </div>
      {deferred.trim().length >= 2 && (
        <ul className="mt-2 max-h-64 overflow-auto rounded-tile bg-surface shadow-md" aria-live="polite">
          {(results.data ?? []).length === 0 && !results.isFetching && <li className="p-3 text-muted">{t("noResults")}</li>}
          {(results.data ?? []).map((c) => (
            <li key={c.id}>
              <button
                type="button"
                disabled={have.has(c.id)}
                onClick={() => {
                  onChange([...draft, { course: c, colorIndex: c.colorIndex, source: "manual", on: true }]);
                  setQ("");
                }}
                className="flex w-full items-center gap-3 px-4 py-2.5 text-start hover:bg-paper disabled:opacity-50"
              >
                <CourseDot index={c.colorIndex} />
                <span dir="ltr" className="font-mono text-meta text-muted">
                  {c.number}
                </span>
                <span className="flex-1">{name(c)}</span>
                {!have.has(c.id) && <Plus className="size-4 text-muted" aria-hidden />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
