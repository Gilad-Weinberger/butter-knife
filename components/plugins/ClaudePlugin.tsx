"use client";
import { ArrowLeft, Check, Copy, ShieldCheck, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useSyncExternalStore, type ReactNode } from "react";
import { useOauthGrants, useRevokeGrant } from "@/lib/api-client/queries";
import { formatDateTime } from "@/lib/format";
import { announce, toast, toastError } from "@/lib/stores/toast";
import { DisconnectButton } from "./FeedRow";
import { PluginIcon, PluginStatus } from "./plugin-style";

const noSubscribe = () => () => {};

/**
 * Settings → Plugins → Claude. Unlike the other plugins it brings nothing in: Claude connects
 * to us, so this page gives the address, lists the approved apps and disconnects them.
 */
export function ClaudePlugin({ headingId }: { headingId: string }) {
  const t = useTranslations("plugins");
  const ts = useTranslations("settings");
  const locale = useLocale();
  const grants = useOauthGrants();
  const revoke = useRevokeGrant();
  const origin = useSyncExternalStore(noSubscribe, () => window.location.origin, () => "");
  const address = `${origin}/api/mcp`;
  const command = `claude mcp add --transport http cheesefork ${address}`;
  const connected = (grants.data?.length ?? 0) > 0;

  return (
    <>
      <a href="#plugins/mcp" className="inline-flex w-fit items-center gap-1.5 rounded-pill px-3 py-1.5 text-meta font-semibold text-muted hover:bg-surface">
        <ArrowLeft className="rtl-flip size-4" aria-hidden /> {t("back")}
      </a>

      <Card>
        <div className="flex items-start gap-4">
          <PluginIcon id="claude" large />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <h2 id={headingId} tabIndex={-1} className="font-display text-title font-black outline-none">
                {t("claude.name")}
              </h2>
              <span className="rounded-pill bg-paper px-2.5 py-0.5 text-meta font-semibold text-muted">{t("mcp.tag")}</span>
              {connected && <PluginStatus state="ok" />}
            </div>
            <p className="mt-1 text-muted">{t("claude.about")}</p>
          </div>
        </div>
      </Card>

      {grants.isError && (
        <Card>
          <div role="alert" className="flex flex-wrap items-center gap-3">
            <p className="flex-1">{t("claude.loadError")}</p>
            <button type="button" onClick={() => void grants.refetch()} className="font-semibold underline">
              {t("retry")}
            </button>
          </div>
        </Card>
      )}

      {grants.data && connected && (
        <Card title={t("connection")}>
          <ul className="divide-y divide-line">
            {grants.data.map((g) => (
              <li key={g.clientId} className="flex flex-wrap items-center gap-3 py-4 first:pt-0 last:pb-0">
                <div className="min-w-48 flex-1">
                  <p className="font-semibold">
                    <bdi>{g.appName}</bdi>
                  </p>
                  <p className="text-meta text-muted">{t("claude.since", { when: formatDateTime(g.grantedAt, locale) })}</p>
                </div>
                <DisconnectButton
                  label={ts("disconnect")}
                  note={t("claude.disconnectNote")}
                  busy={revoke.isPending}
                  onConfirm={() => revoke.mutate(g.clientId, { onSuccess: () => toast(t("disconnected", { name: g.appName })), onError: () => toastError(t("disconnectFailed")) })}
                />
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card title={t(connected ? "claude.another" : "claude.how")}>
        <CopyRow label={t("claude.address")} value={address} />
        <ol className="mt-5 grid list-decimal gap-2 ps-5">
          {(["s1", "s2", "s3"] as const).map((k) => (
            <li key={k}>{t(`claude.${k}`)}</li>
          ))}
        </ol>
        <p className="mt-3 text-meta text-muted">{t("claude.newAccount")}</p>
        <h4 className="mt-6 mb-2 font-semibold">{t("claude.code")}</h4>
        <CopyRow label={t("claude.command")} value={command} />
      </Card>

      <Card title={t("does")}>
        <ul className="grid gap-2">
          {(["f1", "f2"] as const).map((k) => (
            <li key={k} className="flex items-start gap-2">
              <Check className="mt-1 size-4 shrink-0 text-pickle" aria-hidden /> {t(`claude.${k}`)}
            </li>
          ))}
          <li className="flex items-start gap-2">
            <X className="mt-1 size-4 shrink-0 text-overdue-ink" aria-hidden /> {t("claude.cannot")}
          </li>
        </ul>
        <p className="mt-3 text-meta text-muted">{t("claude.limits")}</p>
        <h3 className="mt-5 font-semibold">{t("data")}</h3>
        <p className="mt-1 flex items-start gap-2 text-meta text-muted">
          <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            {t("claude.data")}{" "}
            <a href="/privacy#ai" target="_blank" rel="noopener" className="font-semibold underline underline-offset-2">
              {t("mcp.privacy")}
            </a>
          </span>
        </p>
      </Card>
    </>
  );
}

function CopyRow({ label, value }: { label: string; value: string }) {
  const t = useTranslations("plugins.claude");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      announce(t("copied"));
      toast(t("copied"));
    } catch {
      toastError(t("copyFailed"));
    }
  };
  return (
    <div className="flex items-center gap-2 rounded-input bg-paper p-2 ps-4">
      <code dir="ltr" className="min-w-0 flex-1 text-start text-meta break-all">
        {value}
      </code>
      <button type="button" onClick={() => void copy()} aria-label={`${t("copy")}: ${label}`} className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-pill bg-ink px-4 text-meta font-semibold text-bg">
        <Copy className="size-4" aria-hidden /> {t("copy")}
      </button>
    </div>
  );
}

function Card({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <div className="rounded-card bg-surface p-6 shadow-sm">
      {title && <h3 className="mb-4 font-display text-title font-black">{title}</h3>}
      {children}
    </div>
  );
}
