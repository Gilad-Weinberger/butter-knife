import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { ConsentCard } from "@/components/oauth/ConsentCard";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("consent");
  return { title: t("metaTitle"), robots: { index: false } };
}

/** Where Supabase's OAuth server sends a student who connects Claude (?authorization_id=…). */
export default function ConsentPage() {
  return (
    <main id="main" className="grid min-h-dvh place-items-center p-4">
      <div className="w-full max-w-md rounded-card bg-surface p-8 shadow-md">
        <Suspense fallback={<div className="h-80 animate-pulse rounded-tile bg-paper" />}>
          <ConsentCard />
        </Suspense>
      </div>
    </main>
  );
}
