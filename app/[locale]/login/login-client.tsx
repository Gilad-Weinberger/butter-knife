"use client";
import { useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import type { ReactNode } from "react";

const ERRORS = ["denied", "expired", "failed"] as const;

export function LoginError() {
  const t = useTranslations("login.errors");
  const error = useSearchParams().get("error");
  if (!ERRORS.includes(error as (typeof ERRORS)[number])) return null;
  return (
    <p role="alert" className="mt-4 rounded-input bg-overdue-tint px-4 py-3 text-overdue-ink">
      {t(error as (typeof ERRORS)[number])}
    </p>
  );
}

/** A plain link (full navigation to an API route), carrying ?next= through. */
export function LoginLink({ href, className, children }: { href: string; className?: string; children: ReactNode }) {
  const next = useSearchParams().get("next");
  const sep = href.includes("?") ? "&" : "?";
  const target = next ? `${href}${sep}next=${encodeURIComponent(next)}` : href;
  return (
    <a href={target} className={className}>
      {children}
    </a>
  );
}
