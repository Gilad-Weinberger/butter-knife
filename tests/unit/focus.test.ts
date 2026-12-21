import { describe, expect, it } from "vitest";
import { rankFocus, remainingHours, suggestedSessionMinutes, type FocusCandidate } from "@/shared/domain/focus";

const now = new Date("2026-11-10T08:00:00Z");
const inHours = (h: number) => new Date(now.getTime() + h * 3_600_000);
const item = (id: string, over: Partial<FocusCandidate> = {}): FocusCandidate => ({
  id,
  status: "not_started",
  progress: 0,
  dueAt: inHours(48),
  estimateHours: 3,
  ...over,
});

describe("Today's focus", () => {
  it("puts overdue first, excludes submitted, ignored and undated, limits to 3", () => {
    const ids = rankFocus(
      [
        item("later", { dueAt: inHours(200) }),
        item("overdue", { dueAt: inHours(-5) }),
        item("done", { status: "submitted", dueAt: inHours(1) }),
        item("ignored", { status: "ignored", dueAt: inHours(-10) }),
        item("nodate", { dueAt: null }),
        item("soon", { dueAt: inHours(10) }),
        item("mid", { dueAt: inHours(30) }),
      ],
      now,
    );
    expect(ids).toEqual(["overdue", "soon", "mid"]);
  });
  it("boosts Stuck items", () => {
    const ids = rankFocus([item("a", { dueAt: inHours(20) }), item("b", { dueAt: inHours(25), status: "stuck" })], now);
    expect(ids[0]).toBe("b");
  });
  it("remaining work uses progress and a 3 h default", () => {
    expect(remainingHours({ estimateHours: null, progress: 50 })).toBe(1.5);
  });
});

describe("suggested session length", () => {
  it("splits long work into sessions of at most 2.5 h, 15-minute steps", () => {
    expect(suggestedSessionMinutes(6, null)).toBe(120);
    expect(suggestedSessionMinutes(null, 2)).toBe(120);
    expect(suggestedSessionMinutes(0.25, null)).toBe(30);
    expect(suggestedSessionMinutes(null, null)).toBe(90);
  });
});
