"use client";
import { CalendarPlus, RefreshCw, Users, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";

const PROOFS: { key: "proof1" | "proof2" | "proof3"; Icon: LucideIcon }[] = [
  { key: "proof1", Icon: RefreshCw },
  { key: "proof2", Icon: CalendarPlus },
  { key: "proof3", Icon: Users },
];

/** The sidebar on the public home page: what the app does and a way in, in the sidebar's own frame. */
export function GuestSidebar() {
  const t = useTranslations();
  return (
    <aside aria-label={t("sidebar.label")} className="flex h-full min-h-0 flex-col gap-5 overflow-y-auto rounded-card bg-surface p-5 shadow-sm">
      <section aria-labelledby="guest-title" className="grid gap-3">
        <h1 id="guest-title" className="font-display text-title font-black tracking-tight text-balance">
          {t("marketing.hero")}
        </h1>
        <p className="text-body text-muted text-pretty">{t("marketing.heroSub")}</p>
        <Link
          href="/login"
          className="mt-1 inline-flex h-10 items-center justify-center rounded-pill bg-ink px-5 font-semibold text-bg transition-opacity duration-(--dur-fast) hover:opacity-90"
        >
          {t("marketing.start")}
        </Link>
      </section>

      <section aria-labelledby="guest-proofs" className="grid gap-1">
        <h2 id="guest-proofs" className="px-1 pb-1 text-meta font-semibold text-subtle">
          {t("marketing.proofsTitle")}
        </h2>
        <ul className="grid gap-1">
          {PROOFS.map(({ key, Icon }) => (
            <li key={key} className="flex items-center gap-3 rounded-tile px-1 py-2">
              <span className="grid size-8 shrink-0 place-items-center rounded-pill bg-paper text-muted">
                <Icon className="size-4" aria-hidden />
              </span>
              <span className="text-body">{t(`marketing.${key}`)}</span>
            </li>
          ))}
        </ul>
      </section>

      <footer className="mt-auto grid gap-2 border-t border-line pt-4 text-meta text-subtle">
        <ul className="flex flex-wrap gap-x-3 gap-y-1">
          {(["privacy", "terms", "integrity"] as const).map((d) => (
            <li key={d}>
              <Link href={`/${d}`} className="hover:text-ink">
                {t(`legal.${d}.title`)}
              </Link>
            </li>
          ))}
        </ul>
        <p>{t("common.notAffiliated")}</p>
      </footer>
    </aside>
  );
}
