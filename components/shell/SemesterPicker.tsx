"use client";
import { useLocale, useTranslations } from "next-intl";
import { usePatchMe, useSemesters } from "@/lib/api-client/queries";

export function SemesterPicker({ current }: { current: string | null }) {
  const t = useTranslations("shell");
  const locale = useLocale();
  const { data } = useSemesters();
  const patch = usePatchMe();
  if (!data || data.semesters.length === 0) return null;
  const value = current ?? data.current ?? "";
  const selected = data.semesters.find((s) => s.code === value);
  return (
    <label className="flex items-center gap-2 text-meta text-muted">
      <span className="sr-only">{t("semester")}</span>
      <select
        value={value}
        onChange={(e) => patch.mutate({ currentSemester: e.target.value })}
        className="rounded-pill bg-paper ps-3 pe-5 py-1.5 text-body text-ink"
      >
        {data.semesters.map((s) => (
          <option key={s.code} value={s.code}>
            {locale === "he" ? s.nameHe : s.nameEn}
          </option>
        ))}
      </select>
      {selected?.isPast && <span className="rounded-pill bg-paper px-2 py-0.5">{t("pastSemester")}</span>}
    </label>
  );
}
