"use client";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { FormError } from "@/components/connect/ConnectParts";
import { TaskList, TaskRow } from "@/components/onboarding/TaskList";
import { Button } from "@/components/ui/Button";
import { invalidatePlanning, qk } from "@/lib/api-client/queries";
import { useExtension } from "@/lib/extension/use-extension";
import { useWebworkReady } from "@/lib/extension/use-webwork-ready";
import { useWebworkSwitch } from "@/lib/extension/use-webwork-switch";
import { syncWebwork, type WebworkSyncResult } from "@/lib/extension/webwork-sync";
import { GetExtension } from "./PluginList";

/** WeBWorK has no link to paste: it needs the Chrome extension and Moodle's submitted tracking, then one sync. */
export function WebworkConnect({ onConnected }: { onConnected: () => void }) {
  const t = useTranslations("plugins.webwork");
  const tw = useTranslations("onboarding.extension.webwork");
  const qc = useQueryClient();
  const ext = useExtension(2000);
  const { hasMoodle, semester } = useWebworkReady();
  const { setOff } = useWebworkSwitch();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<WebworkSyncResult | null>(null);

  const connect = async () => {
    if (!semester) return;
    setBusy(true);
    setResult(null);
    try {
      await setOff(false);
      const r = await syncWebwork(semester);
      setResult(r);
      if (r.status === "ok") {
        void qc.invalidateQueries({ queryKey: qk.feeds });
        void qc.invalidateQueries({ queryKey: ["enrollments"] });
        invalidatePlanning(qc);
        onConnected();
      }
    } catch {
      setResult({ status: "failed" });
    } finally {
      setBusy(false);
    }
  };

  const error = result?.status === "timeout" ? tw("timeout") : result?.status === "failed" ? tw("failed") : result?.status === "no-moodle" ? tw("noMoodle") : null;
  return (
    <>
      <TaskList>
        <TaskRow
          state={ext.installed ? "done" : "pending"}
          title={t("needExtension")}
          status={ext.installed === false && !ext.supported ? t("needDesktop") : undefined}
          extra={ext.installed === false && ext.supported ? <GetExtension /> : undefined}
        />
        <TaskRow
          last
          state={hasMoodle ? "done" : "pending"}
          title={t("needMoodle")}
          extra={
            hasMoodle ? undefined : (
              <a href="#plugins/moodle" className="text-meta font-semibold underline">
                {t("openMoodle")}
              </a>
            )
          }
        />
      </TaskList>
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <Button onClick={connect} disabled={busy || !ext.installed || !hasMoodle}>
          {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
          {busy ? tw("running") : t("start")}
        </Button>
      </div>
      {result?.status === "none" && (
        <p role="status" className="mt-4 rounded-tile bg-paper p-3 text-meta">
          {tw("none")}
        </p>
      )}
      <FormError>{error}</FormError>
    </>
  );
}
