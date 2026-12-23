import {
  Ban, Bot, CalendarDays, Check, Clock, CodeXml, Cookie, Database, Eye, FileText, Globe, GraduationCap, Handshake, Info, KeyRound,
  Landmark, Link2, Lock, LogIn, Mail, PencilLine, Puzzle, RefreshCw, Scale, Shield, SlidersHorizontal, Trash2, TriangleAlert, UserRound, UsersRound, type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { LEGAL_TEXTS } from "@/content/legal";
import { LEGAL_DOCS, type LegalBlock, type LegalDoc, type LegalIcon } from "@/content/legal/types";
import { DEFAULT_LOCALE, isLocale } from "@/lib/i18n/config";
import { CONTACT_EMAIL, LEGAL_UPDATED, OPERATORS } from "@/shared/legal";
import { LanguageSwitch } from "./LanguageSwitch";
import { isolateName, rich } from "./LegalRich";
import { LegalToc } from "./LegalToc";

const ICONS: Record<LegalIcon, LucideIcon> = {
  ban: Ban, bot: Bot, calendar: CalendarDays, check: Check, clock: Clock, code: CodeXml, cookie: Cookie,
  database: Database, eye: Eye, file: FileText, globe: Globe, graduation: GraduationCap, handshake: Handshake, key: KeyRound, landmark: Landmark, link: Link2,
  lock: Lock, "log-in": LogIn, mail: Mail, pencil: PencilLine, puzzle: Puzzle, refresh: RefreshCw, scale: Scale, shield: Shield, sliders: SlidersHorizontal,
  trash: Trash2, user: UserRound, users: UsersRound, warning: TriangleAlert,
};

/** Privacy, terms and academic integrity. The text is in content/legal; the short labels are in messages under "legal". */
export async function LegalPage({ doc }: { doc: LegalDoc }) {
  const [t, format, current] = await Promise.all([getTranslations("legal"), getFormatter(), getLocale()]);
  const text = LEGAL_TEXTS[doc][isLocale(current) ? current : DEFAULT_LOCALE];
  const date = format.dateTime(new Date(`${LEGAL_UPDATED}T12:00:00Z`), { day: "numeric", month: "long", year: "numeric" });
  return (
    <div className="mx-auto flex min-h-dvh max-w-5xl flex-col gap-4 p-3 sm:gap-6 sm:p-6">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-2">
        <Link href="/" dir="ltr" className="font-display text-title font-black tracking-tight">
          cheesefork++
        </Link>
        <div className="ms-auto sm:order-last sm:ms-0">
          <LanguageSwitch path={`/${doc}`} />
        </div>
        <nav aria-label={t("pages")} className="w-full sm:ms-auto sm:w-auto">
          <LegalNav current={doc} />
        </nav>
      </header>

      <main id="main" className="grid gap-4 sm:gap-6 lg:grid-cols-[15rem_minmax(0,1fr)] lg:items-start">
        <div className="rounded-card bg-surface p-5 shadow-sm sm:p-8 lg:col-span-2">
          <h1 className="font-display text-display font-black">{t(`${doc}.title`)}</h1>
          <p className="mt-1 text-meta text-muted">{t("updated", { date })}</p>
          <p className="mt-4 max-w-2xl text-body">{rich(text.intro)}</p>
          <h2 className="mt-6 font-semibold">{t("short")}</h2>
          <ul className="mt-3 grid gap-3 sm:grid-cols-2">
            {text.short.map((s) => (
              <li key={s.text} className="flex items-start gap-3">
                <IconTile name={s.icon} />
                <span className="pt-1 text-body">{rich(s.text)}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="lg:sticky lg:top-6 lg:self-start">
          <LegalToc title={t("contents")} items={text.sections.map(({ id, title }) => ({ id, title: isolateName(title) }))} />
        </div>

        <article className="min-w-0 rounded-card bg-surface p-5 shadow-sm sm:p-8">
          {text.sections.map((s, i) => (
            <section key={s.id} id={s.id} aria-labelledby={`${s.id}-title`} className="scroll-mt-4 border-line not-first:mt-8 not-first:border-t not-first:pt-8">
              <h2 id={`${s.id}-title`} className="flex items-center gap-3 font-display text-title font-extrabold">
                <IconTile name={s.icon} />
                <span>
                  {i + 1}. {rich(s.title)}
                </span>
              </h2>
              <div className="mt-3 grid gap-3">
                {s.blocks.map((b, j) => (
                  <Block key={j} block={b} />
                ))}
              </div>
            </section>
          ))}
        </article>
      </main>
      <LegalFooter />
    </div>
  );
}

function IconTile({ name }: { name: LegalIcon }) {
  const Icon = ICONS[name];
  return (
    <span aria-hidden className={`grid size-8 shrink-0 place-items-center rounded-input ${name === "warning" ? "bg-overdue-tint text-overdue-ink" : "bg-sky text-sky-ink"}`}>
      <Icon className="size-4" />
    </span>
  );
}

function Block({ block }: { block: LegalBlock }) {
  if ("p" in block) return <p className="text-body text-muted">{rich(block.p)}</p>;
  if ("ul" in block) {
    return (
      <ul className="grid list-disc gap-1.5 ps-5 text-body text-muted marker:text-subtle">
        {block.ul.map((li) => (
          <li key={li}>{rich(li)}</li>
        ))}
      </ul>
    );
  }
  if ("note" in block) {
    const Icon = block.tone === "warn" ? TriangleAlert : Info;
    return (
      <p className={`flex items-start gap-2.5 rounded-tile p-4 text-body [&_a]:text-inherit [&_strong]:text-inherit ${block.tone === "warn" ? "bg-overdue-tint text-overdue-ink" : "bg-sky text-sky-ink"}`}>
        <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
        <span>{rich(block.note)}</span>
      </p>
    );
  }
  if ("contact" in block) return <Contact />;
  return <Table {...block.table} />;
}

/** A real table on wide screens; on phones each row becomes a small card with its own labels. */
function Table({ head, rows }: { head: string[]; rows: string[][] }) {
  return (
    <div className="overflow-hidden rounded-tile border border-line">
      <table role="table" className="block w-full text-body sm:table">
        <thead role="rowgroup" className="sr-only bg-paper sm:not-sr-only sm:table-header-group">
          <tr role="row">
            {head.map((h) => (
              <th key={h} role="columnheader" scope="col" className="px-4 py-2.5 text-start text-meta font-semibold">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody role="rowgroup" className="block divide-y divide-line sm:table-row-group">
          {rows.map((r) => (
            <tr key={r[0]} role="row" className="grid gap-1 p-4 sm:table-row sm:p-0">
              {r.map((cell, i) =>
                i === 0 ? (
                  <th key={i} role="rowheader" scope="row" className="text-start align-top font-semibold sm:px-4 sm:py-3">
                    {rich(cell)}
                  </th>
                ) : (
                  <td key={i} role="cell" className="align-top text-muted sm:px-4 sm:py-3">
                    <span className="me-1.5 text-meta font-semibold sm:hidden" aria-hidden>
                      {head[i]}:
                    </span>
                    {rich(cell)}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

async function Contact() {
  const [t, current] = await Promise.all([getTranslations("legal"), getLocale()]);
  return (
    <div className="grid gap-2 rounded-tile bg-paper p-4 text-body">
      <p className="flex items-center gap-2.5 font-semibold">
        <UsersRound className="size-4 shrink-0 text-muted" aria-hidden />
        {OPERATORS[isLocale(current) ? current : DEFAULT_LOCALE]}
      </p>
      <p className="flex items-center gap-2.5 text-muted">
        <Mail className="size-4 shrink-0" aria-hidden />
        {CONTACT_EMAIL ? (
          <a href={`mailto:${CONTACT_EMAIL}`} dir="ltr" className="font-semibold text-ink underline underline-offset-2">
            {CONTACT_EMAIL}
          </a>
        ) : (
          t("contactSoon")
        )}
      </p>
    </div>
  );
}

async function LegalNav({ current }: { current?: LegalDoc }) {
  const t = await getTranslations("legal");
  return (
    <ul className="flex flex-wrap gap-1 text-meta">
      {LEGAL_DOCS.map((d) => (
        <li key={d}>
          <Link
            href={`/${d}`}
            aria-current={d === current ? "page" : undefined}
            className="block rounded-pill px-3 py-1.5 font-semibold text-muted hover:bg-surface aria-[current=page]:bg-surface aria-[current=page]:text-ink"
          >
            {t(`${d}.title`)}
          </Link>
        </li>
      ))}
    </ul>
  );
}

async function LegalFooter() {
  const t = await getTranslations();
  return (
    <footer className="flex flex-col items-center gap-2 pb-6 text-center text-meta text-muted">
      <LegalNav />
      <p>{t("common.notAffiliated")}</p>
    </footer>
  );
}
