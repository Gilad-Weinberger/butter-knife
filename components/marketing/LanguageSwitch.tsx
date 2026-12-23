import { Languages } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";

const OPTIONS = [
  { id: "he", label: "עב", name: "עברית" },
  { id: "en", label: "EN", name: "English" },
] as const;

/**
 * Hebrew | English for the public pages. /he/x and /en/x save the language and come back to /x
 * (proxy.ts). Plain links, not <Link>: prefetching one would already switch the language.
 */
export async function LanguageSwitch({ path }: { path: `/${string}` }) {
  const [t, locale] = await Promise.all([getTranslations("legal"), getLocale()]);
  return (
    <div role="group" aria-label={t("language")} className="flex items-center gap-1 rounded-pill bg-surface p-1 text-meta shadow-sm">
      <Languages className="ms-1.5 me-0.5 size-4 text-muted" aria-hidden />
      {OPTIONS.map((o) => (
        <a
          key={o.id}
          href={`/${o.id}${path}`}
          lang={o.id}
          rel="nofollow"
          aria-label={o.name}
          aria-current={o.id === locale ? "true" : undefined}
          className="grid h-7 min-w-9 place-items-center rounded-pill px-2 font-semibold text-muted hover:text-ink aria-[current=true]:bg-ink aria-[current=true]:text-bg"
        >
          {o.label}
        </a>
      ))}
    </div>
  );
}
