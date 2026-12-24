"use client";
import { CheckCircle2, Loader2, Puzzle, ShieldCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { EXTENSION_STORE_URL } from "@/lib/extension/bridge";
import { useExtension } from "@/lib/extension/use-extension";

/**
 * How to add the companion extension: from the Chrome Web Store when NEXT_PUBLIC_BUTTERKNIFE_EXTENSION_STORE_URL
 * is set, else (and always, for developers) unpacked from a build of extension/ (docs/adr/0004).
 */
export function ExtensionInstall() {
  const t = useTranslations("extension.install");
  const ext = useExtension(2000);
  const b = (chunks: ReactNode) => <strong className="font-semibold">{chunks}</strong>;
  const code = (chunks: ReactNode) => (
    <code dir="ltr" className="rounded bg-surface px-1 font-mono text-meta">
      {chunks}
    </code>
  );
  return (
    <section aria-labelledby="ext-title" className="mx-auto my-6 w-full max-w-xl self-start rounded-card bg-surface p-6 shadow-md sm:p-8">
      <Puzzle className="size-8" aria-hidden />
      <h1 id="ext-title" className="mt-4 font-display text-display font-black">
        {t("title")}
      </h1>
      <p className="mt-2 text-muted">{t("sub")}</p>

      <div className="mt-6 flex items-center gap-3 rounded-tile bg-paper p-4" role="status">
        {ext.installed ? (
          <>
            <CheckCircle2 className="size-5 text-pickle" aria-hidden />
            <p className="flex-1 font-semibold">{t("installed", { version: ext.version ?? "" })}</p>
          </>
        ) : ext.supported || ext.installed === null ? (
          <>
            <Loader2 className="size-5 animate-spin text-muted" aria-hidden />
            <p className="flex-1">{t("waiting")}</p>
          </>
        ) : (
          <p className="flex-1">{t("unsupported")}</p>
        )}
      </div>

      {EXTENSION_STORE_URL && !ext.installed && (
        <a
          href={EXTENSION_STORE_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-4 inline-flex h-11 items-center gap-2 rounded-pill bg-ink px-6 font-semibold text-bg outline-none hover:opacity-90 focus-visible:shadow-(--focus-ring)"
        >
          <Puzzle className="size-4" aria-hidden />
          {t("store")}
        </a>
      )}

      <h2 className="mt-8 font-display text-title font-black">{EXTENSION_STORE_URL ? t("devTitle") : t("stepsTitle")}</h2>
      <ol className="mt-3 grid list-none gap-4">
        {(["s1", "s2", "s3", "s4"] as const).map((k, n) => (
          <li key={k} className="flex gap-3">
            <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-pill bg-ink text-meta font-bold text-bg">
              {n + 1}
            </span>
            <p className="min-w-0 flex-1 pt-0.5">{t.rich(k, { b, code })}</p>
          </li>
        ))}
      </ol>

      <h2 className="mt-8 font-display text-title font-black">{t("dataTitle")}</h2>
      <ul className="mt-3 grid gap-2 text-meta">
        {(["d1", "d2", "d3"] as const).map((k) => (
          <li key={k} className="flex items-start gap-2">
            <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
            {t(k)}
          </li>
        ))}
      </ul>
    </section>
  );
}
