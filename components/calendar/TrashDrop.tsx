"use client";
import { Trash2 } from "lucide-react";
import { useEffect, useState, type RefObject } from "react";
import { isOver, pointOf } from "./place-card";

/**
 * The bin, shown only while a planned block is dragged. It only draws: the drag library owns the
 * pointer, and CalendarView checks the drop. Keyboard users delete from the block's card.
 */
export function TrashDrop({ ref }: { ref: RefObject<HTMLDivElement | null> }) {
  const [over, setOver] = useState(false);
  useEffect(() => {
    const onMove = (e: Event) => {
      const p = pointOf(e);
      if (p && ref.current) setOver(isOver(ref.current.getBoundingClientRect(), p.x, p.y));
    };
    document.addEventListener("pointermove", onMove, true);
    document.addEventListener("touchmove", onMove, { capture: true, passive: true });
    return () => {
      document.removeEventListener("pointermove", onMove, true);
      document.removeEventListener("touchmove", onMove, true);
    };
  }, [ref]);
  return (
    <div
      ref={ref}
      aria-hidden
      data-trash=""
      data-over={over || undefined}
      className={`pointer-events-none absolute start-3 bottom-3 z-20 grid size-[72px] place-items-center rounded-card shadow-lg transition-[background-color,color,scale] duration-(--dur-fast) ${over ? "scale-110 bg-overdue-ink text-surface" : "bg-overdue-tint text-overdue-ink"}`}
    >
      <Trash2 className="size-7" />
    </div>
  );
}
