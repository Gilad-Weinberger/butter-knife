"use client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { FormError } from "@/components/connect/ConnectParts";
import { GradescopeCoursePicker } from "@/components/connect/GradescopeCoursePicker";
import { ConnectNotice } from "@/components/connect/ConnectNotice";
import { gradescopeError, useGradescopeConnect } from "@/components/connect/use-gradescope-connect";
import { TaskList, TaskRow } from "@/components/onboarding/TaskList";
import { Button } from "@/components/ui/Button";
import { invalidatePlanning, useActiveSemester, useMe } from "@/lib/api-client/queries";
import { listGradescopeCourses, syncGradescope } from "@/lib/extension/gradescope-sync";
import { useExtension } from "@/lib/extension/use-extension";
import { useGradescopeReady } from "@/lib/extension/use-gradescope-ready";
import { toastError } from "@/lib/stores/toast";
import { GetExtension } from "./PluginList";

/** Gradescope has no link to paste: the Chrome extension reads the student's own pages. */
export function GradescopeConnect({ onConnected }: { onConnected: () => void }) {
  const t = useTranslations("plugins.gradescope");
  const ext = useExtension(2000);
  const semester = useActiveSemester();
  const { state, run, cancel } = useGradescopeConnect(semester);
  const busy = state === "running";
  const error = gradescopeError(state);
  return (
    <>
      <TaskList>
        <TaskRow
          last
          state={ext.installed ? "done" : "pending"}
          title={t("needExtension")}
          status={ext.installed === false && !ext.supported ? t("needDesktop") : undefined}
          extra={ext.installed === false && ext.supported ? <GetExtension /> : undefined}
        />
      </TaskList>
      <p className="mt-4 text-meta text-muted">{t("signInNote")}</p>
      <ConnectNotice kind="gradescope" className="mt-4" />
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button onClick={() => void run().then((r) => r?.status === "ok" && onConnected())} disabled={busy || !ext.installed || !semester}>
          {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
          {busy ? t("running") : t("start")}
        </Button>
        {busy && (
          <button type="button" onClick={cancel} className="text-meta text-muted underline">
            {t("cancel")}
          </button>
        )}
      </div>
      <FormError>{error && t(`error.${error}`)}</FormError>
    </>
  );
}

/** On the connected plugin's page: which Gradescope course is which of the student's courses. */
export function GradescopeCourses() {
  const t = useTranslations("plugins.gradescope");
  const qc = useQueryClient();
  const me = useMe();
  const { ready, loaded, installed, semester } = useGradescopeReady();
  const [syncing, setSyncing] = useState(false);
  const list = useQuery({
    queryKey: ["gradescope-courses", semester],
    queryFn: ({ signal }) => listGradescopeCourses(semester!, { signal }),
    enabled: ready,
    staleTime: 10 * 60_000,
    refetchOnWindowFocus: false,
    retry: false,
  });

  if (loaded && !installed) return <p className="text-meta text-muted">{t("notReady")}</p>;
  if (list.isPending) return <div className="h-16 animate-pulse rounded-tile bg-paper" />;
  if (list.isError || list.data.status !== "ok") {
    const signedOut = list.data?.status === "signed-out";
    return (
      <div className="flex flex-wrap items-center gap-3">
        <p className="min-w-48 flex-1 text-meta text-muted">{signedOut ? t("signedOut") : t(`error.${(list.data && gradescopeError(list.data as never)) ?? "failed"}`)}</p>
        {signedOut && (
          <a href="https://www.gradescope.com/login" target="_blank" rel="noopener noreferrer" className="rounded-pill bg-ink px-4 py-1.5 text-meta font-semibold text-bg">
            {t("signIn")}
          </a>
        )}
        <button type="button" onClick={() => void list.refetch()} className="text-meta font-semibold underline">
          {t("retry")}
        </button>
      </div>
    );
  }

  const { courses, plan } = list.data;
  const choices = me.data?.prefs.gradescopeCourses ?? {};
  const asked = new Set(plan.ask.map((a) => a.id));
  // Courses matched by hand stay listed, so a choice can be changed.
  const chosen = courses.filter((c) => c.id in choices && !asked.has(c.id)).map((c) => ({ id: c.id, name: [c.shortName, c.fullName].filter(Boolean).join(" · "), term: c.term, otherTerm: false }));
  const automatic = plan.read.filter((r) => !(r.id in choices));
  const rows = [...plan.ask, ...chosen];
  const resync = async () => {
    if (!semester) return;
    setSyncing(true);
    try {
      const r = await syncGradescope(semester);
      if (r.status !== "ok") toastError(t(`error.${gradescopeError(r) ?? "failed"}`));
      void list.refetch();
      invalidatePlanning(qc);
    } catch {
      toastError(t("error.failed"));
    } finally {
      setSyncing(false);
    }
  };
  return (
    <div className="grid gap-4">
      {automatic.length > 0 && <p className="text-meta text-muted">{t("match.automatic", { list: automatic.map((r) => r.courseNumber).join(", ") })}</p>}
      {rows.length > 0 ? (
        <>
          <p className="text-meta">{t("match.body")}</p>
          <GradescopeCoursePicker courses={rows} semester={semester!} onSaved={() => void resync()} />
        </>
      ) : (
        automatic.length === 0 && <p className="text-meta text-muted">{t("match.none")}</p>
      )}
      {syncing && (
        <p role="status" className="inline-flex items-center gap-2 text-meta text-muted">
          <Loader2 className="size-4 animate-spin" aria-hidden /> {t("running")}
        </p>
      )}
    </div>
  );
}
