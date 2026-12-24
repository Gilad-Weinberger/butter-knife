"use client";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { rememberPage } from "@/lib/last-page";

/** Remembers the last page outside Feedback, for a bug report. Nothing is sent from here. */
export function LastPage() {
  const pathname = usePathname();
  useEffect(() => rememberPage(pathname), [pathname]);
  return null;
}
