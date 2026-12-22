"use client";
import { useTranslations } from "next-intl";
import type { MouseEvent } from "react";
import { canUseExtension, openThroughExtension } from "@/lib/extension/bridge";
import { toast } from "@/lib/stores/toast";

/**
 * Click handler for an item's external link (primaryLink). On grades.cs and WeBWorK the plain link
 * stops short of the assignment, so a plain click asks the extension to open the assignment itself
 * and falls back to the link. Ctrl / middle clicks and other sites stay ordinary links.
 */
export function useOpenLink() {
  const t = useTranslations("item");
  return (e: MouseEvent<HTMLAnchorElement>, link: { url: string; site: string }, title: string) => {
    if (link.site !== "grpp" && link.site !== "webwork") return;
    if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || !canUseExtension()) return;
    e.preventDefault();
    const target = link.site === "grpp" ? ({ type: "grpp.open", url: link.url } as const) : ({ type: "webwork.open", launchUrl: link.url, setName: title } as const);
    void openThroughExtension(target).then((opened) => {
      if (!opened) window.open(link.url, "_blank", "noopener,noreferrer");
      else if (link.site === "webwork") toast(t("opening", { site: t("source.webwork") })); // finding the set takes a moment
    });
  };
}
