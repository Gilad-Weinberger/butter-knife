import { Suspense } from "react";
import { HomeView } from "@/components/home/HomeView";

/**
 * /app: data loads from /api/v1 on the client (ADR-0001), so the shell prerenders.
 * HomeView reads the current time (due-date labels), so it renders at request time
 * inside Suspense; the skeleton is what gets prerendered.
 */
export default function AppHome() {
  return (
    <Suspense fallback={<HomeSkeleton />}>
      <HomeView />
    </Suspense>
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
