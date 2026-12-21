"use client";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { itemsQuery, useActiveSemester, useEnrollments, usePutEnrollments } from "@/lib/api-client/queries";
import { CourseListEditor, type DraftCourse } from "./CourseListEditor";
import { OnboardingFrame } from "./OnboardingFrame";

export function CoursesStep() {
  const t = useTranslations("onboarding");
  const router = useRouter();
  const qc = useQueryClient();
  const semester = useActiveSemester();
  const enrollments = useEnrollments(semester);
  const put = usePutEnrollments();
  const [draft, setDraft] = useState<DraftCourse[] | null>(null);
  const [error, setError] = useState(false);

  // The "done" step fans out the first open items: have them ready before it opens.
  useEffect(() => {
    void qc.prefetchQuery(itemsQuery);
  }, [qc]);

  const current: DraftCourse[] =
    draft ?? (enrollments.data ?? []).map((e) => ({ course: e.course, colorIndex: e.colorIndex, source: e.source, on: !e.hidden }));

  const save = async () => {
    if (!semester) return;
    setError(false);
    try {
      await put.mutateAsync({
        semester,
        courses: current.filter((d) => d.on).map((d) => ({ courseId: d.course.id, hidden: false })),
      });
      // Saving marks the items stale: refetch now (without hidden courses), not when "done" mounts.
      void qc.prefetchQuery(itemsQuery);
      router.push("/app/onboarding/done");
    } catch {
      setError(true);
    }
  };

  return (
    <OnboardingFrame
      step="courses"
      wide
      title={t("coursesTitle")}
      subtitle={t("coursesSub")}
      footer={
        <Button onClick={save} disabled={put.isPending || !semester || enrollments.isPending}>
          {t("continue")}
        </Button>
      }
    >
      {enrollments.isPending || !semester ? (
        <p className="text-muted">{t("loading")}</p>
      ) : (
        <CourseListEditor semester={semester} draft={current} onChange={setDraft} />
      )}
      {error && (
        <p role="alert" className="mt-4 rounded-tile bg-overdue-tint p-3 text-overdue-ink">
          {t("errors.generic")}
        </p>
      )}
    </OnboardingFrame>
  );
}
