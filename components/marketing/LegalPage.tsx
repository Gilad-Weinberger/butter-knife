import Link from "next/link";
import { getTranslations } from "next-intl/server";

export type LegalDoc = "privacy" | "terms" | "integrity";
type Section = { h: string; p: string };

/** Static legal/policy page; copy lives in messages under legal.<doc>. */
export async function LegalPage({ doc }: { doc: LegalDoc }) {
  const t = await getTranslations("legal");
  const sections = t.raw(`${doc}.sections`) as Section[];
  return (
    <main id="main" className="mx-auto flex min-h-dvh max-w-3xl flex-col gap-6 p-3 sm:p-6">
      <nav className="flex items-center justify-between pt-2">
        <Link href="/" dir="ltr" className="font-display text-title font-black tracking-tight">
          cheesefork++
        </Link>
        <LegalNav current={doc} />
      </nav>
      <article className="rounded-card bg-surface p-6 shadow-sm sm:p-10">
        <h1 className="font-display text-display font-black">{t(`${doc}.title`)}</h1>
        <p className="mt-1 text-meta text-muted">{t("updated", { date: t(`${doc}.updated`) })}</p>
        <p className="mt-6 text-body">{t(`${doc}.intro`)}</p>
        {sections.map((s) => (
          <section key={s.h} className="mt-6">
            <h2 className="font-display text-title font-extrabold">{s.h}</h2>
            <p className="mt-2 text-body whitespace-pre-line text-muted">{s.p}</p>
          </section>
        ))}
      </article>
      <LegalFooter />
    </main>
  );
}

async function LegalNav({ current }: { current?: LegalDoc }) {
  const t = await getTranslations("legal");
  return (
    <ul className="flex flex-wrap gap-1 text-meta">
      {(["privacy", "terms", "integrity"] as const).map((d) => (
        <li key={d}>
          <Link href={`/${d}`} aria-current={d === current ? "page" : undefined} className="rounded-pill px-3 py-1.5 font-semibold text-muted hover:bg-surface aria-[current=page]:bg-surface aria-[current=page]:text-ink">
            {t(`${d}.title`)}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Footer used by the marketing and legal pages. */
export async function LegalFooter() {
  const t = await getTranslations();
  return (
    <footer className="flex flex-col items-center gap-2 pb-6 text-center text-meta text-subtle">
      <LegalNav />
      <p>{t("common.notAffiliated")}</p>
    </footer>
  );
}
