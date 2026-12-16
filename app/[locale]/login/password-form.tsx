"use client";
import { useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { AuthResult, type AuthResultData } from "@/shared/contracts/auth";
import { ApiError, api } from "@/lib/api-client/fetcher";

type Mode = "signin" | "signup";

const field =
  "mt-1 block h-11 w-full rounded-input bg-paper px-4 text-body text-ink placeholder:text-subtle outline-none focus-visible:shadow-[var(--focus-ring)]";

export function PasswordForm() {
  const t = useTranslations("login");
  const next = useSearchParams().get("next") ?? undefined;
  const [mode, setMode] = useState<Mode>("signin");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const form = new FormData(e.currentTarget);
    const email = String(form.get("email") ?? "");
    const password = String(form.get("password") ?? "");
    setPending(true);
    try {
      const res =
        mode === "signin"
          ? await api<AuthResultData>("/api/auth/password-login", AuthResult, { method: "POST", body: { email, password, next } })
          : await api<AuthResultData>("/api/auth/signup", AuthResult, {
              method: "POST",
              body: { email, password, displayName: String(form.get("displayName") ?? ""), next },
            });
      // Full navigation: the new session cookies apply to everything that loads next.
      window.location.href = res.redirectTo;
    } catch (err) {
      setPending(false);
      if (!(err instanceof ApiError)) return setError(t("errors.generic"));
      if (err.code === "unauthenticated") return setError(t("errors.wrongCredentials"));
      if (err.code === "conflict") return setError(t("errors.exists"));
      if (err.code === "rate_limited") return setError(t("errors.rateLimited"));
      if (err.code === "validation_failed") return setError(t(mode === "signup" ? "errors.invalidSignup" : "errors.invalid"));
      setError(t("errors.generic"));
    }
  }

  return (
    <div className="mt-6">
      <div role="tablist" aria-label={t("title")} className="grid grid-cols-2 gap-1 rounded-pill bg-paper p-1">
        {(["signin", "signup"] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="tab"
            aria-selected={mode === m}
            onClick={() => {
              setMode(m);
              setError(null);
            }}
            className="rounded-pill py-1.5 text-body font-semibold text-muted aria-selected:bg-surface aria-selected:text-ink aria-selected:shadow-sm"
          >
            {t(m === "signin" ? "tabSignin" : "tabSignup")}
          </button>
        ))}
      </div>
      <form onSubmit={onSubmit} className="mt-4 space-y-3" noValidate={false}>
        {mode === "signup" && (
          <label className="block text-meta font-semibold text-muted">
            {t("displayName")}
            <input name="displayName" required maxLength={120} autoComplete="name" className={field} />
          </label>
        )}
        <label className="block text-meta font-semibold text-muted">
          {t("email")}
          <input name="email" type="email" required autoComplete="email" dir="ltr" className={field} />
        </label>
        <label className="block text-meta font-semibold text-muted">
          {t("password")}
          <input
            name="password"
            type="password"
            required
            minLength={mode === "signup" ? 8 : 1}
            maxLength={72}
            autoComplete={mode === "signup" ? "new-password" : "current-password"}
            dir="ltr"
            className={field}
          />
          {mode === "signup" && <span className="mt-1 block text-meta font-normal text-subtle">{t("passwordHint")}</span>}
        </label>
        {error && (
          <p role="alert" className="rounded-input bg-overdue-tint px-4 py-3 text-body text-overdue-ink">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={pending}
          className="flex h-12 w-full items-center justify-center rounded-pill bg-ink font-semibold text-bg disabled:opacity-60"
        >
          {pending ? t("pending") : t(mode === "signin" ? "submitSignin" : "submitSignup")}
        </button>
      </form>
    </div>
  );
}
