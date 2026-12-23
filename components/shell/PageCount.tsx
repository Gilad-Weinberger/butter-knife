"use client";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { countEvent } from "@/lib/api-client/analytics";
import { useUi } from "@/lib/stores/ui";
import { analyticsPage } from "@/shared/domain/analytics-page";

/** Counts pages and side panels by name (docs/analytics.md). Rendered only for students who left it on. */
export function PageCount() {
  const pathname = usePathname();
  const peekKind = useUi((s) => s.peek?.kind);
  const peekId = useUi((s) => s.peek?.id);
  useEffect(() => {
    // The address may carry the language prefix after the proxy's rewrite.
    const page = analyticsPage(pathname.replace(/^\/(he|en)(?=\/)/, ""));
    if (page) countEvent({ event: "page_viewed", ...page });
  }, [pathname]);
  useEffect(() => {
    if (peekKind && peekId) countEvent({ event: "peek_opened", kind: peekKind });
  }, [peekKind, peekId]);
  return null;
}
