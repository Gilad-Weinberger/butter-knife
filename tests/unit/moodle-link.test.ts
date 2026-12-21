import { describe, expect, it } from "vitest";
import { isMoodleActivityUrl, moodleActivityUrl, moodleDayUrl } from "@/shared/domain/moodle-status";

const ROOT = "https://moodle26.technion.ac.il";

describe("Moodle links", () => {
  it("keeps only activity pages on the student's own Moodle", () => {
    expect(moodleActivityUrl(`${ROOT}/mod/assign/view.php?id=123`, ROOT)).toBe(`${ROOT}/mod/assign/view.php?id=123`);
    expect(moodleActivityUrl(`${ROOT}/mod/quiz/view.php?id=9`, new URL(ROOT))).toBe(`${ROOT}/mod/quiz/view.php?id=9`);
    expect(moodleActivityUrl("https://moodle25.technion.ac.il/mod/assign/view.php?id=123", ROOT)).toBeNull();
    expect(moodleActivityUrl("https://evil.example/mod/assign/view.php?id=123", ROOT)).toBeNull();
    expect(moodleActivityUrl(`${ROOT}/login/logout.php`, ROOT)).toBeNull();
    expect(moodleActivityUrl("javascript:alert(1)", ROOT)).toBeNull();
    expect(moodleActivityUrl(null, ROOT)).toBeNull();
  });

  it("links an event with no page to its day in the Moodle calendar", () => {
    expect(moodleDayUrl(ROOT, "2026-12-31T21:59:00.000Z", "10195")).toBe(`${ROOT}/calendar/view.php?view=day&course=1&time=1798754340#event_10195`);
    expect(moodleDayUrl(ROOT, "2026-12-31T21:59:00.000Z", "ww:set 1")).toBe(`${ROOT}/calendar/view.php?view=day&time=1798754340`);
  });

  it("tells activity links from calendar links", () => {
    expect(isMoodleActivityUrl(`${ROOT}/mod/assign/view.php?id=123`)).toBe(true);
    expect(isMoodleActivityUrl(`${ROOT}/calendar/view.php?view=day&time=1`)).toBe(false);
    expect(isMoodleActivityUrl(null)).toBe(false);
  });
});
