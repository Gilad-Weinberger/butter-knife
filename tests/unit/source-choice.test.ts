import { describe, expect, it } from "vitest";
import { effectiveMuted, sourceAllowed, storedMuted } from "@/shared/domain/source-choice";

describe("per-course source choice", () => {
  it("GR++ is possible on CS courses only", () => {
    expect(sourceAllowed("grpp", "234114")).toBe(true);
    expect(sourceAllowed("grpp", "236350")).toBe(true);
    expect(sourceAllowed("grpp", "104031")).toBe(false);
    expect(sourceAllowed("moodle", "104031")).toBe(true);
  });

  it("everything allowed is on until turned off; GR++ outside CS is always off", () => {
    expect(effectiveMuted("234114", [])).toEqual([]);
    expect(effectiveMuted("234114", ["grpp"])).toEqual(["grpp"]);
    expect(effectiveMuted("104031", [])).toEqual(["grpp"]);
    expect(effectiveMuted("104031", ["moodle"])).toEqual(["moodle", "grpp"]);
  });

  it("stores only offs a course can have", () => {
    expect(storedMuted("234114", ["grpp"])).toEqual(["grpp"]);
    expect(storedMuted("104031", ["grpp", "webwork"])).toEqual(["webwork"]);
  });
});
