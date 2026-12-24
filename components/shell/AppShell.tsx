"use client";
import { useTranslations } from "next-intl";
import Image from "next/image";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { useMe } from "@/lib/api-client/queries";
import { GradescopeAutoSync } from "@/components/extension/GradescopeAutoSync";
import { WebworkAutoSync } from "@/components/extension/WebworkAutoSync";
import { SearchButton, SiteSearch } from "@/components/search/SiteSearch";
import { GuestProvider } from "@/lib/guest";
import { AnalyticsNotice } from "./AnalyticsNotice";
import { FeedbackLink } from "./FeedbackLink";
import { FilesReady } from "./FilesReady";
import { LastPage } from "./LastPage";
import { NotificationsBell } from "./NotificationsBell";
import { PageCount } from "./PageCount";
import { ThemeSync } from "./ThemeSync";
import { UserMenu } from "./UserMenu";

/** The app frame. `guest` is the public home page: same layout, a sign-in button instead of the account controls. */
export function AppShell({ children, guest = false }: { children: ReactNode; guest?: boolean }) {
  return (
    <GuestProvider guest={guest}>
      <Frame guest={guest}>{children}</Frame>
    </GuestProvider>
  );
}

function Frame({ children, guest }: { children: ReactNode; guest: boolean }) {
  const t = useTranslations();
  const me = useMe();
  // Locked to the viewport: the page never scrolls, its panes (sidebar, calendar, main) do.
  return (
    <div className="flex h-dvh w-full flex-col gap-3 overflow-hidden p-3">
      <a href="#calendar" className="skip-link">
        {t("common.skipToCalendar")}
      </a>
      <header className="flex min-w-0 lg:relative lg:z-40 items-center gap-2 rounded-tile bg-surface px-3 py-2 shadow-sm sm:gap-3 sm:px-4">
        {/* Controls at inline-start, logo at inline-end: Hebrew gets the logo on the left, English on the right. */}
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          {guest ? (
            <Link href="/login" className="inline-flex h-9 items-center rounded-pill bg-ink px-4 text-meta font-semibold text-bg transition-opacity duration-(--dur-fast) hover:opacity-90">
              {t("shell.signIn")}
            </Link>
          ) : (
            <>
              <UserMenu me={me.data ?? null} />
              <FeedbackLink />
              <Suspense fallback={null}>
                <SearchButton />
              </Suspense>
            </>
          )}
        </div>
        <div className="ms-auto flex shrink-0 items-center gap-2 sm:gap-3">
          {!guest && <NotificationsBell />}
          {/* Text last: it lands at the outer edge (very left in Hebrew, very right in English), the image just inside it. Signed in on a narrow phone there is no room for the image. */}
          <Link href={guest ? "/" : "/app"} className="flex shrink-0 items-center gap-2 rounded-input outline-none focus-visible:shadow-(--focus-ring)">
            <Image src="/butterknife-logo.png" alt="" width={529} height={230} loading="eager" className={`h-6 w-auto sm:h-8 ${guest ? "" : "max-[430px]:hidden"}`} />
            <span dir="ltr" className="font-display text-body font-black tracking-tight sm:text-title">ButterKnife</span>
          </Link>
        </div>
      </header>
      {!guest && me.data && <AnalyticsNotice me={me.data} />}
      <main id="main" className="flex min-h-0 flex-1 gap-3 overflow-y-auto">
        {children}
      </main>
      {!guest && me.data && me.data.prefs.analytics !== false && <PageCount />}
      {/* These read the address, which isn't known while the page's frame is built ahead of time. */}
      {!guest && (
        <Suspense fallback={null}>
          <LastPage />
          <FilesReady />
          <SiteSearch />
        </Suspense>
      )}
      {!guest && <ThemeSync />}
      {!guest && <WebworkAutoSync />}
      {!guest && <GradescopeAutoSync />}
    </div>
  );
}
