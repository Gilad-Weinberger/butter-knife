import { describe, expect, it } from "vitest";
import { findFreeSlots } from "@/shared/domain/slots";

// 2026-12-16 is a Wednesday; Jerusalem is UTC+2 in December.
const at = (iso: string) => new Date(iso);

describe("findFreeSlots", () => {
  it("returns the nearest free slots inside waking hours, snapped to 15 minutes", () => {
    const slots = findFreeSlots({ now: at("2026-12-16T10:07:00Z"), deadline: at("2026-12-20T21:59:00Z"), minutes: 90, busy: [] });
    expect(slots.map((s) => s.start.toISOString())).toEqual([
      "2026-12-16T10:15:00.000Z",
      "2026-12-16T12:45:00.000Z",
      "2026-12-16T15:15:00.000Z",
    ]);
    expect(slots.every((s) => s.end.getTime() - s.start.getTime() === 90 * 60_000)).toBe(true);
  });

  it("skips busy intervals and moves to the next morning after 22:00", () => {
    const slots = findFreeSlots({
      now: at("2026-12-16T18:00:00Z"), // 20:00 local
      deadline: null,
      minutes: 60,
      busy: [{ start: at("2026-12-17T06:00:00Z"), end: at("2026-12-17T08:00:00Z") }], // 08:00–10:00 local
      count: 2,
    });
    expect(slots.map((s) => s.start.toISOString())).toEqual(["2026-12-16T18:00:00.000Z", "2026-12-17T08:00:00.000Z"]);
  });

  it("returns nothing when the deadline leaves no room", () => {
    expect(findFreeSlots({ now: at("2026-12-16T10:00:00Z"), deadline: at("2026-12-16T10:30:00Z"), minutes: 60, busy: [] })).toEqual([]);
  });
});
