"use client";
import { Check, Laptop, ShieldCheck, X } from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { ApiError } from "@/lib/api-client/fetcher";
import { useOauthDecision, useOauthRequest } from "@/lib/api-client/queries";

/** Leaves for the app that asked. The server has already checked the address. */
const leave = (url: string) => window.location.assign(url);

function problemOf(error: unknown): "expired" | "blocked" | "failed" {
  if (error instanceof ApiError && error.status === 404) return "expired";
  if (error instanceof ApiError && error.status === 403) return "blocked";
  return "failed";
}

/** "Claude wants to connect": who is asking, what it can and can't do, Allow or Don't allow. */
export function ConsentCard() {
  const t = useTranslations("consent");
  const id = useSearchParams().get("authorization_id");
  const request = useOauthRequest(id);
  const decision = useOauthDecision();
  const [leaving, setLeaving] = useState(false);
  const data = request.data;

  // Approved before: nothing to ask.
  const known = data?.kind === "redirect" ? data.redirectUrl : null;
  useEffect(() => {
    if (known) leave(known);
  }, [known]);

  const error = request.error ?? decision.error;
  // Signed out: the API client is already on its way to the login page, which comes back here.
  const signedOut = error instanceof ApiError && error.status === 401;
  if (!id || (error && !signedOut)) {
    const problem = id ? problemOf(error) : "expired";
    return (
      <div role="alert">
        <h1 className="font-display text-title font-black">{t(`problem.${problem}.title`)}</h1>
        <p className="mt-2 text-muted">{t(`problem.${problem}.body`)}</p>
        <Link href="/app" className="mt-6 inline-flex h-10 items-center rounded-pill bg-ink px-5 font-semibold text-bg">
          {t("home")}
        </Link>
      </div>
    );
  }
  if (!data || data.kind === "redirect") return <div role="status" aria-label={t("loading")} className="h-80 animate-pulse rounded-tile bg-paper" />;

  const decide = (approve: boolean) =>
    decision.mutate(
      { id, approve },
      {
        onSuccess: (r) => {
          setLeaving(true);
          leave(r.redirectUrl);
        },
      },
    );
  const busy = decision.isPending || leaving;

  return (
    <>
      <h1 className="font-display text-title font-black">{t("title", { app: data.appName })}</h1>
      <p className="mt-2 text-meta text-muted">
        {t.rich("account", { email: () => <bdi className="font-semibold text-ink">{data.email}</bdi> })}
      </p>

      <h2 className="mt-6 font-semibold">{t("canTitle")}</h2>
      <ul className="mt-2 grid gap-2">
        {(["read", "add", "edit"] as const).map((k) => (
          <li key={k} className="flex items-start gap-2">
            <Check className="mt-1 size-4 shrink-0 text-pickle" aria-hidden /> {t(`can.${k}`)}
          </li>
        ))}
      </ul>
      <h2 className="mt-5 font-semibold">{t("cannotTitle")}</h2>
      <ul className="mt-2 grid gap-2">
        {(["delete", "account", "others"] as const).map((k) => (
          <li key={k} className="flex items-start gap-2">
            <X className="mt-1 size-4 shrink-0 text-overdue-ink" aria-hidden /> {t(`cannot.${k}`)}
          </li>
        ))}
      </ul>

      <p className="mt-5 flex items-start gap-2 text-meta text-muted">
        <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
        <span>{t.rich("sentTo", { host: () => <bdi dir="ltr" className="font-semibold text-ink">{data.redirectHost}</bdi> })}</span>
      </p>
      {data.local && (
        <p className="mt-3 flex items-start gap-2 rounded-input bg-overdue-tint px-4 py-3 text-meta text-overdue-ink">
          <Laptop className="mt-0.5 size-4 shrink-0" aria-hidden /> {t("local")}
        </p>
      )}

      <div className="mt-6 grid grid-cols-2 gap-2">
        <Button variant="secondary" disabled={busy} onClick={() => decide(false)}>
          {t("deny")}
        </Button>
        <Button disabled={busy} onClick={() => decide(true)}>
          {t("allow")}
        </Button>
      </div>
      <p className="mt-4 text-meta text-muted">
        {t("later")}{" "}
        <a href="/privacy#ai" target="_blank" rel="noopener" className="font-semibold underline underline-offset-2">
          {t("policy")}
        </a>
      </p>
    </>
  );
}
