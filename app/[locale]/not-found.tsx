import Link from "next/link";
import { getTranslations } from "next-intl/server";

export default async function NotFound() {
  const t = await getTranslations("notFound");
  return (
    <main className="grid min-h-dvh place-items-center p-6">
      <div className="rounded-card bg-surface p-10 text-center shadow-md">
        <p className="font-display text-hero font-black">404</p>
        <h1 className="mt-2 text-title font-semibold">{t("title")}</h1>
        <Link href="/" className="mt-6 inline-block rounded-pill bg-ink px-5 py-2.5 font-semibold text-bg">
          {t("back")}
        </Link>
      </div>
    </main>
  );
}
