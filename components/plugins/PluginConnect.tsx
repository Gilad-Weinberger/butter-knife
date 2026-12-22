"use client";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { FeedLinkFields, FeedLinkResult, FeedLinkSubmit, useFeedLinkForm } from "@/components/connect/feed-link-form";
import { GrppFields, GrppResult, GrppSubmit, useGrppForm } from "@/components/connect/grpp-form";
import { MoodleAutoConnect } from "@/components/onboarding/MoodleAutoConnect";
import { MoodleChoice } from "@/components/onboarding/MoodleChoice";
import { MoodleStatusConnect } from "@/components/onboarding/MoodleStatusConnect";
import { useActiveSemester } from "@/lib/api-client/queries";
import { useExtension } from "@/lib/extension/use-extension";
import type { MoodleStatusFinish } from "@/shared/contracts/moodle-status";
import type { PluginId } from "@/shared/domain/plugins";
import { GradescopeConnect } from "./GradescopeConnect";
import { WebworkConnect } from "./WebworkConnect";

/** Which Moodle connection to make: "choose" asks (a first connection), the others go straight to it. */
export type MoodleWay = "choose" | "moodle" | "moodle_ws";

/** A plugin's connect form, in place. The same forms as onboarding, without the wizard around them. */
export function PluginConnect({ id, way, onConnected }: { id: PluginId; way: MoodleWay; onConnected: (tracking?: MoodleStatusFinish) => void }) {
  switch (id) {
    case "moodle":
      return <MoodleConnect initial={way} onConnected={onConnected} />;
    case "cheesefork":
      return <LinkConnect kind="cheesefork" onConnected={() => onConnected()} />;
    case "grpp":
      return <GrppConnect onConnected={() => onConnected()} />;
    case "webwork":
      return <WebworkConnect onConnected={() => onConnected()} />;
    case "gradescope":
      return <GradescopeConnect onConnected={() => onConnected()} />;
  }
}

function LinkConnect({ kind, onConnected }: { kind: "moodle" | "cheesefork"; onConnected: () => void }) {
  const form = useFeedLinkForm(kind, onConnected);
  return (
    <>
      <FeedLinkFields form={form} />
      <FeedLinkResult form={form} />
      <div className="mt-4">
        <FeedLinkSubmit form={form} />
      </div>
    </>
  );
}

function GrppConnect({ onConnected }: { onConnected: () => void }) {
  const form = useGrppForm(onConnected);
  return (
    <>
      <GrppFields form={form} />
      <GrppResult form={form} />
      <div className="mt-4">
        <GrppSubmit form={form} />
      </div>
    </>
  );
}

function MoodleConnect({ initial, onConnected }: { initial: MoodleWay; onConnected: (tracking?: MoodleStatusFinish) => void }) {
  const t = useTranslations("onboarding.moodle");
  const semester = useActiveSemester();
  const extension = useExtension();
  const [way, setWay] = useState(initial);
  if (way === "choose") {
    return (
      <>
        <p className="mb-4 font-semibold">{t("choice.title")}</p>
        <MoodleChoice onBasic={() => setWay("moodle")} onFull={() => setWay("moodle_ws")} />
      </>
    );
  }
  if (way === "moodle") return <LinkConnect kind="moodle" onConnected={() => onConnected()} />;
  const toCalendar = initial === "choose" ? () => setWay("moodle") : undefined;
  return (
    <>
      {/* Wait for the extension's answer: the by-hand guide asks the server for a sign-in link as soon as it shows. */}
      {extension.installed === null ? (
        <div className="h-40 animate-pulse rounded-tile bg-paper" />
      ) : extension.installed ? (
        <MoodleAutoConnect semester={semester ?? undefined} onDone={onConnected} onFallback={toCalendar} />
      ) : (
        <MoodleStatusConnect semester={semester ?? undefined} onDone={onConnected} onFallback={toCalendar} />
      )}
      {toCalendar && (
        <button type="button" onClick={toCalendar} className="mt-4 text-meta text-muted underline">
          {t("status.changedMind")}
        </button>
      )}
    </>
  );
}
