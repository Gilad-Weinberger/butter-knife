"use client";
import { useThemeSync } from "@/lib/api-client/use-set-theme";

/** Draws nothing: keeps this browser on the theme saved in the student's profile. */
export function ThemeSync() {
  useThemeSync();
  return null;
}
