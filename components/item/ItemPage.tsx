"use client";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Toaster } from "@/components/ui/Toaster";
import { ItemView } from "./ItemView";

/** Full page for an assignment or task (/app/a/:id, /app/t/:id). */
export function ItemPage({ kind, id }: { kind: "assignment" | "task"; id: string }) {
  const t = useTranslations("item");
  return (
    <div className="mx-auto w-full max-w-3xl self-start">
      <Link href="/app" className="mb-3 inline-flex items-center gap-1.5 rounded-pill px-3 py-1.5 text-meta font-semibold text-muted hover:bg-surface">
        <ArrowLeft className="rtl-flip size-4" aria-hidden /> {t("backToCalendar")}
      </Link>
      <div className="rounded-card bg-surface shadow-sm">
        <ItemView kind={kind} id={id} mode="page" />
      </div>
      <Toaster />
    </div>
  );
}
