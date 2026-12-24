"use client";
import { PanelLeftOpen } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { RefreshProgress } from "./RefreshProgress";
import { RefreshSources } from "./RefreshSources";
import { filterCounts } from "./sidebar-model";
import { useItems } from "@/lib/api-client/queries";
import { useUi } from "@/lib/stores/ui";

/** The desktop sidebar folded to a narrow rail: expand, refresh (with its progress), and the open / overdue counts. */
export function SidebarRail() {
  const t = useTranslations("sidebar");
  const setSidebarCollapsed = useUi((s) => s.setSidebarCollapsed);
  const items = useItems();
  const [now] = useState(() => Date.now());
  const counts = filterCounts(items.data?.items ?? [], now);

  return (
    <aside aria-label={t("label")} className="flex h-full flex-col items-center gap-2 rounded-card bg-surface py-3 shadow-sm">
      <button
        type="button"
        onClick={() => setSidebarCollapsed(false)}
        aria-label={t("expand")}
        title={`${t("expand")} ([)`}
        className="grid size-8 place-items-center rounded-pill text-muted hover:bg-paper hover:text-ink focus-visible:shadow-(--focus-ring) focus-visible:outline-none"
      >
        <PanelLeftOpen className="size-4 rtl:-scale-x-100" aria-hidden />
      </button>
      <RefreshSources />
      <RefreshProgress vertical />
      <button
        type="button"
        onClick={() => setSidebarCollapsed(false)}
        aria-label={t("openCount", { count: counts.all })}
        title={t("openCount", { count: counts.all })}
        className="grid min-w-8 place-items-center rounded-pill bg-paper px-1.5 py-1 font-mono text-meta font-semibold text-ink hover:bg-line"
      >
        {counts.all}
      </button>
      {counts.overdue > 0 && (
        <button
          type="button"
          onClick={() => setSidebarCollapsed(false)}
          aria-label={t("filterCount", { label: t("filter.overdue"), count: counts.overdue })}
          title={t("filterCount", { label: t("filter.overdue"), count: counts.overdue })}
          className="grid min-w-8 place-items-center rounded-pill bg-overdue-tint px-1.5 py-1 font-mono text-meta font-semibold text-overdue-ink"
        >
          {counts.overdue}
        </button>
      )}
    </aside>
  );
}
