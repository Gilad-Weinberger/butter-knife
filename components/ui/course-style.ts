import type { CSSProperties } from "react";
import { courseColor } from "@/shared/domain/course-color";

/**
 * Course colors as CSS variables (--c-bar / --c-tint / --c-ink). The .course-*
 * classes in globals.css read them, and re-derive tint and ink in dark mode.
 */
export function courseVars(index: number | null | undefined): CSSProperties {
  if (index === null || index === undefined) return { "--c-bar": "var(--subtle)", "--c-tint": "var(--paper)", "--c-ink": "var(--ink)" } as CSSProperties;
  const c = courseColor(index);
  return { "--c-bar": c.bar, "--c-tint": c.tint, "--c-ink": c.ink } as CSSProperties;
}
