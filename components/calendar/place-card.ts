export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const GAP = 8;
const EDGE = 12;

/** Where the small card goes: beside the event on the roomier side, else under or over it, always inside the window. */
export function placeCard(event: Box, card: { width: number; height: number }, view: { width: number; height: number }): { left: number; top: number } {
  const clamp = (v: number, max: number) => Math.max(EDGE, Math.min(v, max));
  const maxLeft = view.width - card.width - EDGE;
  const maxTop = view.height - card.height - EDGE;
  const before = event.left;
  const after = view.width - event.right;
  if (Math.max(before, after) >= card.width + GAP + EDGE) {
    return { left: clamp(after >= before ? event.right + GAP : event.left - GAP - card.width, maxLeft), top: clamp(event.top, maxTop) };
  }
  const below = event.bottom + GAP;
  const top = below <= maxTop || view.height - event.bottom >= event.top ? below : event.top - GAP - card.height;
  return { left: clamp((event.left + event.right - card.width) / 2, maxLeft), top: clamp(top, maxTop) };
}

/** Is the pointer on the bin? A few pixels of slack make it easier to hit. */
export function isOver(bin: Box, x: number, y: number, slack = 8): boolean {
  return x >= bin.left - slack && x <= bin.right + slack && y >= bin.top - slack && y <= bin.bottom + slack;
}

/** The pointer's place in a mouse or touch event. */
export function pointOf(e: Event): { x: number; y: number } | null {
  const touch = "changedTouches" in e ? (e as TouchEvent).changedTouches[0] : null;
  if (touch) return { x: touch.clientX, y: touch.clientY };
  if ("clientX" in e) return { x: (e as MouseEvent).clientX, y: (e as MouseEvent).clientY };
  return null;
}
