import { Suspense } from "react";
import { HomeView } from "@/components/home/HomeView";
import { AppShell } from "@/components/shell/AppShell";

/**
 * Public home: the app's calendar page in guest mode (empty, read-only, a sign-in
 * button in the header). Signed-in visitors are sent to /app by proxy.ts.
 */
export default function Home() {
  return (
    <AppShell guest>
      <Suspense fallback={<HomeSkeleton />}>
        <HomeView />
      </Suspense>
    </AppShell>
  );
}

function HomeSkeleton() {
  return (
    <div className="flex min-h-0 flex-1 gap-3" aria-hidden>
      <div className="hidden w-[340px] shrink-0 animate-pulse rounded-card bg-surface lg:block" />
      <div className="flex-1 animate-pulse rounded-card bg-surface" />
    </div>
  );
}
