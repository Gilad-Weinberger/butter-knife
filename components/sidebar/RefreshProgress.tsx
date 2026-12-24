"use client";
import { Check, LoaderCircle, TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import { percentOf, toolState } from "@/lib/refresh-progress";
import { useRefresh, type RefreshRow } from "@/lib/stores/refresh";

/** The strip's window of rotated names, in rem. The slide moves by exactly one of them. */
const STRIP_H = 6;

/**
 * How far the reload is: the tool being read, a bar and the percentage of all of them. When a tool is
 * done its name slides up and away and the next one comes from below. In the folded sidebar (`vertical`) the
 * word is turned to read from bottom to top, so it slides along its own line, the way it is read.
 */
export function RefreshProgress({ vertical = false }: { vertical?: boolean }) {
  const t = useTranslations();
  const { steps, rows } = useRefresh();
  const shown = rows.at(-1);
  if (!shown) return null;
  const percent = percentOf(steps);
  const nameOf = (row: RefreshRow) => (row === "upToDate" ? t("sidebar.refreshDone") : t(`plugins.${row}.name`));
  const text = t("sidebar.refreshing", { tool: nameOf(shown), percent });
  const past = rows.length - 1;

  const names = rows.map((row, i) => {
    const state = row === "upToDate" ? "done" : toolState(steps, row);
    const Icon = state === "running" ? LoaderCircle : state === "failed" ? TriangleAlert : Check;
    const tone = state === "running" ? "animate-spin text-muted" : state === "failed" ? "text-overdue-ink" : "text-accent";
    const icon = <Icon aria-hidden className={`size-3.5 shrink-0 ${tone} ${vertical ? "rotate-180" : ""}`} />;
    return vertical ? (
      <span key={i} style={{ height: `${STRIP_H}rem` }} className="grid place-items-center">
        {/* Vertical text reads downwards: half a turn makes it read upwards. The icon turns back. */}
        <span className="inline-flex rotate-180 items-center gap-1 whitespace-nowrap [writing-mode:vertical-rl]">
          <bdi>{nameOf(row)}</bdi>
          {icon}
        </span>
      </span>
    ) : (
      <span key={i} className="flex h-6 items-center gap-1 whitespace-nowrap">
        {icon}
        <bdi>{nameOf(row)}</bdi>
      </span>
    );
  });

  return (
    <div
      role="progressbar"
      aria-label={t("sidebar.refreshSources")}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      aria-valuetext={text}
      title={text}
      className={`text-meta font-semibold ${vertical ? "grid w-10 justify-items-center gap-1.5" : "flex h-10 min-w-0 flex-1 items-center gap-2 px-1"}`}
    >
      {vertical ? (
        // Left to right in both languages, so the icon is always at the top.
        <div dir="ltr" data-names style={{ height: `${STRIP_H}rem` }} className="w-10 overflow-hidden">
          <div style={{ transform: `translateY(${past * -STRIP_H}rem)` }} className="transition-transform duration-(--dur-spring) ease-out">
            {names}
          </div>
        </div>
      ) : (
        <div data-names className="h-6 w-22 shrink-0 overflow-hidden">
          <div style={{ transform: `translateY(${past * -1.5}rem)` }} className="transition-transform duration-(--dur-spring) ease-out">
            {names}
          </div>
        </div>
      )}
      <div className={`h-1.5 overflow-hidden rounded-pill bg-paper ${vertical ? "w-full" : "min-w-0 flex-1"}`}>
        <div style={{ width: `${percent}%` }} className="h-full rounded-pill bg-accent transition-[width] duration-(--dur-spring) ease-out" />
      </div>
      <span className={`tabular ${vertical ? "" : "w-9 shrink-0 text-end"}`}>{percent}%</span>
    </div>
  );
}
