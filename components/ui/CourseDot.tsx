import { courseVars } from "./course-style";

export function CourseDot({ index, className = "" }: { index: number | null | undefined; className?: string }) {
  return <span aria-hidden className={`inline-block size-2.5 shrink-0 rounded-pill bg-(--c-bar) ${className}`} style={courseVars(index)} />;
}
