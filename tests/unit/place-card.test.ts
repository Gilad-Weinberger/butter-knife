import { describe, expect, it } from "vitest";
import { isOver, placeCard } from "@/components/calendar/place-card";

const card = { width: 340, height: 300 };
const view = { width: 1280, height: 800 };
const box = (left: number, top: number, w = 150, h = 60) => ({ left, top, right: left + w, bottom: top + h });

describe("placeCard", () => {
  it("goes to the roomier side of the event", () => {
    expect(placeCard(box(200, 200), card, view)).toEqual({ left: 358, top: 200 });
    expect(placeCard(box(1000, 200), card, view)).toEqual({ left: 652, top: 200 });
  });
  it("stays inside the window at the bottom", () => {
    expect(placeCard(box(200, 760), card, view).top).toBe(800 - 300 - 12);
  });
  it("goes under a wide event, or over it near the bottom", () => {
    expect(placeCard(box(20, 100, 1240), card, view)).toEqual({ left: 470, top: 168 });
    expect(placeCard(box(20, 700, 1240), card, view).top).toBe(700 - 8 - 300);
  });
  it("never leaves a narrow or short window at the start", () => {
    expect(placeCard(box(0, 0, 700), card, { width: 700, height: 200 })).toEqual({ left: 180, top: 12 });
  });
});

describe("isOver", () => {
  const bin = box(10, 10, 72, 72);
  it("has a little slack around the bin", () => {
    expect(isOver(bin, 40, 40)).toBe(true);
    expect(isOver(bin, 89, 40)).toBe(true);
    expect(isOver(bin, 95, 40)).toBe(false);
  });
});
