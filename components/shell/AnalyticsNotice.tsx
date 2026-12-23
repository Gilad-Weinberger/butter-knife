"use client";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { usePatchMe } from "@/lib/api-client/queries";
import type { Me } from "@/shared/contracts/me";

/** Tells each student about the usage counts and how to turn them off. Stays until it is closed; waits while onboarding is open. */
export function AnalyticsNotice({ me }: { me: Me }) {
  const t = useTranslations("analyticsNotice");
  const patch = usePatchMe();
  const pathname = usePathname();
  if (me.prefs.analyticsNoticeSeen || me.prefs.analytics === false || pathname.includes("/app/onboarding")) return null;
  return (
    <section aria-label={t("label")} className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-tile bg-sky px-4 py-2.5 text-meta text-sky-ink">
      <p className="min-w-0 flex-1 basis-64">
        {t("body")}{" "}
        <Link href="/privacy#statistics" className="font-semibold underline underline-offset-2">
          {t("policy")}
        </Link>
        {" · "}
        <Link href="/app/settings#privacy" className="font-semibold underline underline-offset-2">
          {t("settings")}
        </Link>
      </p>
      <button
        type="button"
        disabled={patch.isPending}
        onClick={() => patch.mutate({ prefs: { analyticsNoticeSeen: true } })}
        className="rounded-pill bg-ink px-4 py-1.5 font-semibold text-bg outline-none focus-visible:shadow-(--focus-ring)"
      >
        {t("close")}
      </button>
    </section>
  );
}
