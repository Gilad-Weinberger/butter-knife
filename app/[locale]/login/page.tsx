import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense, type ReactNode } from "react";
import { LoginError, LoginLink } from "./login-client";
import { PasswordForm } from "./password-form";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("login");
  return { title: t("title") };
}

export default async function LoginPage() {
  const t = await getTranslations("login");
  // A new tab, so a half-filled form isn't lost.
  const legal = (href: "/terms" | "/privacy") =>
    function LegalLink(chunks: ReactNode) {
      return (
        <a href={href} target="_blank" rel="noopener" className="font-semibold text-ink underline underline-offset-2">
          {chunks}
        </a>
      );
    };
  return (
    <main id="main" className="grid min-h-dvh place-items-center p-4">
      <div className="w-full max-w-sm rounded-card bg-surface p-8 shadow-md">
        <h1 className="font-display text-display font-black">{t("title")}</h1>
        <Suspense fallback={null}>
          <LoginError />
        </Suspense>
        <Suspense fallback={<span className="mt-6 block h-12 rounded-pill bg-paper" />}>
          <LoginLink href="/api/auth/login" className="mt-6 flex h-12 items-center justify-center rounded-pill bg-ink font-semibold text-off-white">
            {t("google")}
          </LoginLink>
        </Suspense>
        <div className="my-5 flex items-center gap-3 text-meta text-muted">
          <span className="h-px flex-1 bg-line" />
          {t("or")}
          <span className="h-px flex-1 bg-line" />
        </div>
        <Suspense fallback={null}>
          <PasswordForm />
        </Suspense>
        <p className="mt-4 text-meta text-muted">{t("privacyNote")}</p>
        <p className="mt-3 border-t border-line pt-3 text-meta text-muted">{t.rich("agree", { terms: legal("/terms"), privacy: legal("/privacy") })}</p>
      </div>
    </main>
  );
}
