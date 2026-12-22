"use client";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { useEnrollments, useMe, usePatchMe } from "@/lib/api-client/queries";
import { toastError } from "@/lib/stores/toast";
import type { GradescopeAsk } from "@/shared/contracts/gradescope";

const LATER = "";
const NEVER = "none";

/**
 * Matches Gradescope courses to the student's own: each is one of their courses, "don't
 * import", or left for later. Saved in their prefs, so it is asked once per course.
 */
export function GradescopeCoursePicker({ courses, semester, onSaved }: { courses: readonly GradescopeAsk[]; semester: string; onSaved: () => void }) {
  const t = useTranslations("plugins.gradescope.match");
  const locale = useLocale();
  const me = useMe();
  const patch = usePatchMe();
  const enrollments = useEnrollments(semester);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const saved = me.data?.prefs.gradescopeCourses ?? {};
  const mine = (enrollments.data ?? []).filter((e) => !e.hidden);

  const valueOf = (id: string) => draft[id] ?? (saved[id] === null ? NEVER : (saved[id] ?? LATER));
  const changed = Object.keys(draft).length > 0;
  const save = async () => {
    const next = { ...saved };
    for (const [id, v] of Object.entries(draft)) {
      if (v === LATER) delete next[id];
      else next[id] = v === NEVER ? null : v;
    }
    try {
      await patch.mutateAsync({ prefs: { gradescopeCourses: next } });
      setDraft({});
      onSaved();
    } catch {
      toastError(t("saveFailed"));
    }
  };

  if (enrollments.data && mine.length === 0) return <p className="text-meta text-muted">{t("noCourses")}</p>;
  const row = (c: GradescopeAsk) => (
    <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <label htmlFor={`gs-${c.id}`} className="min-w-40 flex-1">
        <span className="block font-semibold" dir="auto">
          {c.name}
        </span>
        {c.term && (
          <span className="block text-meta text-muted" dir="auto">
            {c.term}
          </span>
        )}
      </label>
      <select
        id={`gs-${c.id}`}
        value={valueOf(c.id)}
        disabled={patch.isPending}
        onChange={(e) => setDraft((d) => ({ ...d, [c.id]: e.target.value }))}
        className="h-10 max-w-full min-w-48 rounded-input border border-line bg-surface px-3 text-meta outline-none focus-visible:shadow-(--focus-ring)"
      >
        <option value={LATER}>{t("later")}</option>
        <option value={NEVER}>{t("never")}</option>
        {mine.map((e) => (
          <option key={e.course.id} value={e.course.number}>
            {`${e.course.number} · ${(locale === "en" && e.course.nameEn) || e.course.nameHe}`}
          </option>
        ))}
      </select>
    </li>
  );
  const current = courses.filter((c) => !c.otherTerm);
  const others = courses.filter((c) => c.otherTerm);
  return (
    <div className="grid gap-4">
      {current.length > 0 && <ul className="grid gap-3">{current.map(row)}</ul>}
      {others.length > 0 && (
        <details>
          <summary className="cursor-pointer text-meta font-semibold text-muted">{t("otherTerms", { count: others.length })}</summary>
          <ul className="mt-3 grid gap-3">{others.map(row)}</ul>
        </details>
      )}
      {changed && (
        <Button className="w-fit" onClick={() => void save()} disabled={patch.isPending}>
          {t("save")}
        </Button>
      )}
    </div>
  );
}
