"use client";
import { ChevronRight, Puzzle } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { useActiveSemester, useDeleteFeed, useFeeds, useMe, useOauthGrants, useSemesters } from "@/lib/api-client/queries";
import { EXTENSION_STORE_URL } from "@/lib/extension/bridge";
import { useExtension } from "@/lib/extension/use-extension";
import { toast, toastError } from "@/lib/stores/toast";
import { CLAUDE_PLUGIN, pluginOfFeed, pluginState, visiblePlugins, type PluginState, type SettingsPluginId } from "@/shared/domain/plugins";
import { DisconnectButton, FeedRow } from "./FeedRow";
import { PluginIcon, PluginStatus } from "./plugin-style";

export function PluginList({ headingId }: { headingId: string }) {
  const t = useTranslations("plugins");
  const semester = useActiveSemester();
  const me = useMe();
  const feeds = useFeeds();
  const grants = useOauthGrants();
  const rows: Row[] = visiblePlugins(me.data?.faculty ?? null, feeds.data ?? [], semester).map((id) => ({ id, state: pluginState(id, feeds.data ?? [], semester) }));
  // Offered once the owner turns the flag on; a student who already connected it always sees it.
  const claude = (grants.data?.length ?? 0) > 0;
  if (claude || me.data?.flags.claude) rows.push({ id: CLAUDE_PLUGIN, state: grants.isError ? "unknown" : claude ? "ok" : "available" });
  const connected = rows.filter((r) => r.state !== "available");
  const available = rows.filter((r) => r.state === "available");
  return (
    <>
      <div>
        <h2 id={headingId} tabIndex={-1} className="font-display text-title font-black outline-none">
          {t("title")}
        </h2>
        <p className="mt-1 text-muted">{t("sub")}</p>
      </div>
      {feeds.isError ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-card bg-surface p-4 shadow-sm">
          <p className="flex-1">{t("loadError")}</p>
          <button type="button" onClick={() => void feeds.refetch()} className="font-semibold underline">
            {t("retry")}
          </button>
        </div>
      ) : feeds.isPending || me.isPending || !semester ? (
        <div className="h-72 animate-pulse rounded-card bg-surface" />
      ) : (
        <>
          <Group title={t("connected")} rows={connected} />
          <Group title={t("available")} rows={available} />
          <OtherConnections semester={semester} />
        </>
      )}
      <ExtensionRow />
    </>
  );
}

/** "unknown": its connections couldn't be loaded, which says nothing about the other plugins. */
type Row = { id: SettingsPluginId; state: PluginState | "unknown" };

function Group({ title, rows }: { title: string; rows: Row[] }) {
  const t = useTranslations("plugins");
  if (rows.length === 0) return null;
  return (
    <div className="grid gap-2">
      <h3 className="px-1 text-meta font-semibold text-muted">{title}</h3>
      <ul className="divide-y divide-line overflow-hidden rounded-card bg-surface shadow-sm">
        {rows.map(({ id, state }) => (
          <li key={id}>
            {/* A plain link: next/link changes the hash without the hashchange event that settings listens to. */}
            <a href={`#plugins/${id}`} className="group/row flex items-center gap-3 p-4 outline-none hover:bg-paper focus-visible:rounded-card focus-visible:shadow-[inset_0_0_0_2px_var(--accent)]">
              <PluginIcon id={id} />
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{t(`${id}.name`)}</span>
                <span className="block text-meta text-muted">{state === "unknown" ? t("claude.loadError") : t(`${id}.short`)}</span>
              </span>
              {state === "available" ? (
                <span className="shrink-0 rounded-pill bg-ink px-4 py-1.5 text-meta font-semibold text-bg">{t("connect")}</span>
              ) : (
                <>
                  {state !== "unknown" && <PluginStatus state={state} />}
                  <ChevronRight className="rtl-flip size-4 shrink-0 text-subtle" aria-hidden />
                </>
              )}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Connections no plugin page shows: other semesters and generic calendars. */
function OtherConnections({ semester }: { semester: string }) {
  const t = useTranslations("plugins");
  const ts = useTranslations("settings");
  const feeds = useFeeds();
  const del = useDeleteFeed();
  const locale = useLocale();
  const sems = useSemesters();
  const semesterName = (code: string) => {
    const s = sems.data?.semesters.find((x) => x.code === code);
    return s ? (locale === "he" ? s.nameHe : s.nameEn) : code;
  };
  const others = (feeds.data ?? []).filter((f) => pluginOfFeed(f, semester) === null);
  if (others.length === 0) return null;
  return (
    <div className="grid gap-2">
      <h3 className="px-1 text-meta font-semibold text-muted">{t("other")}</h3>
      <ul className="divide-y divide-line rounded-card bg-surface p-4 shadow-sm">
        {others.map((f) => (
          <FeedRow
            key={f.id}
            feed={f}
            title={`${ts(`kind.${f.kind}`)}${f.semester && f.semester !== semester ? ` · ${semesterName(f.semester)}` : ""}`}
            actions={
              <DisconnectButton
                label={ts("disconnect")}
                busy={del.isPending}
                onConfirm={() => del.mutate(f.id, { onSuccess: () => toast(t("disconnected", { name: ts(`kind.${f.kind}`) })), onError: () => toastError(t("disconnectFailed")) })}
              />
            }
          />
        ))}
      </ul>
    </div>
  );
}

function ExtensionRow() {
  const t = useTranslations("plugins.extension");
  const ext = useExtension();
  let status: ReactNode = null;
  if (ext.installed) status = t("installed", { version: ext.version ?? "" });
  else if (ext.installed === false) status = ext.supported ? t("missing") : t("unsupported");
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-card border border-line p-4">
      <Puzzle className="size-5 shrink-0 text-muted" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{t("title")}</p>
        <p className="min-h-4 text-meta text-muted">{status}</p>
      </div>
      {ext.installed === false && ext.supported && <GetExtension />}
    </div>
  );
}

export function GetExtension() {
  const t = useTranslations("plugins.extension");
  return (
    <a href={EXTENSION_STORE_URL ?? "/app/extension"} target="_blank" rel="noopener noreferrer" className="shrink-0 rounded-pill bg-ink px-4 py-1.5 text-meta font-semibold text-bg hover:opacity-90">
      {t("get")}
    </a>
  );
}
