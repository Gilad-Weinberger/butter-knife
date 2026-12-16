import type { Metadata } from "next";
import { Geist_Mono, Heebo, Inter, Rubik } from "next/font/google";
import { notFound } from "next/navigation";
import { locale as rootLocale } from "next/root-params";
import { NextIntlClientProvider } from "next-intl";
import { getTranslations } from "next-intl/server";
import { Providers } from "@/components/providers";
import { LOCALES, dirFor, isLocale } from "@/lib/i18n/config";
import { THEME_SCRIPT } from "@/lib/theme-script";
import "../globals.css";

const rubik = Rubik({ variable: "--font-rubik", subsets: ["latin", "hebrew"], weight: ["800", "900"], display: "swap" });
const inter = Inter({ variable: "--font-inter", subsets: ["latin"], display: "swap" });
const heebo = Heebo({ variable: "--font-heebo", subsets: ["hebrew"], display: "swap" });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"], display: "swap" });

export async function generateStaticParams() {
  return LOCALES.map((locale) => ({ locale }));
}

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("meta");
  return { title: { default: t("title"), template: `%s · ${t("title")}` }, description: t("description") };
}

export default async function RootLayout({ children }: LayoutProps<"/[locale]">) {
  const locale = await rootLocale();
  if (!isLocale(locale)) notFound();

  return (
    <html
      lang={locale}
      dir={dirFor(locale)}
      data-theme="light"
      suppressHydrationWarning
      className={`${rubik.variable} ${inter.variable} ${heebo.variable} ${geistMono.variable}`}
    >
      <head>
        {/* Sets data-theme before first paint. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="min-h-dvh">
        <NextIntlClientProvider>
          <Providers>{children}</Providers>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
