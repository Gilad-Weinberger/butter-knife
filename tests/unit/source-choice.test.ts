import { describe, expect, it } from "vitest";
import { effectiveMuted, sourceAllowed, storedMuted } from "@/shared/domain/source-choice";

const winter = (number: string) => ({ number, semester: "202601" });

describe("per-course source choice", () => {
  it("GR++ is possible on CS courses only", () => {
    expect(sourceAllowed("grpp", winter("234129"))).toBe(true);
    expect(sourceAllowed("grpp", winter("236350"))).toBe(true);
    expect(sourceAllowed("grpp", winter("104031"))).toBe(false);
    expect(sourceAllowed("moodle", winter("104031"))).toBe(true);
  });

  it.each(["234114", "234117"])("%s has no GR++ in winter 2026/27, only in that semester", (number) => {
    expect(sourceAllowed("grpp", winter(number))).toBe(false);
    expect(sourceAllowed("moodle", winter(number))).toBe(true);
    expect(effectiveMuted(winter(number), [])).toEqual(["grpp"]);
    expect(storedMuted(winter(number), ["grpp"])).toEqual([]);
    expect(sourceAllowed("grpp", { number, semester: "202602" })).toBe(true);
  });

  it("everything allowed is on until turned off; GR++ outside CS is always off", () => {
    expect(effectiveMuted(winter("234129"), [])).toEqual([]);
    expect(effectiveMuted(winter("234129"), ["grpp"])).toEqual(["grpp"]);
    expect(effectiveMuted(winter("104031"), [])).toEqual(["grpp"]);
    expect(effectiveMuted(winter("104031"), ["moodle"])).toEqual(["moodle", "grpp"]);
  });

  it("stores only offs a course can have", () => {
    expect(storedMuted(winter("234129"), ["grpp"])).toEqual(["grpp"]);
    expect(storedMuted(winter("104031"), ["grpp", "webwork"])).toEqual(["webwork"]);
  });
});
