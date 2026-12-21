import { describe, expect, it } from "vitest";
import { autoForm, hostAllowed, parseSets, parseTools, setListFragment } from "../lib/webwork";

const strict = { allowFixture: false };

describe("parseTools", () => {
  const ok = { launchUrl: "https://moodle26.technion.ac.il/mod/lti/launch.php?id=123", courseNumber: "104031", courseName: "Infi 1" };
  it("keeps Moodle LTI launch links with a course number", () => {
    expect(parseTools([ok], strict)).toEqual([ok]);
  });
  it("drops other hosts, paths, missing ids and course numbers", () => {
    expect(
      parseTools(
        [
          { ...ok, launchUrl: "https://evil.example/mod/lti/launch.php?id=1" },
          { ...ok, launchUrl: "https://moodle26.technion.ac.il/mod/assign/view.php?id=1" },
          { ...ok, launchUrl: "https://moodle26.technion.ac.il/mod/lti/launch.php" },
          { ...ok, courseNumber: "abc" },
          { ...ok, launchUrl: "http://localhost:4010/mod/lti/launch.php?id=1" },
        ],
        strict,
      ),
    ).toEqual([]);
    expect(parseTools([{ ...ok, launchUrl: "http://localhost:4010/mod/lti/launch.php?id=1" }], { allowFixture: true })).toHaveLength(1);
    expect(parseTools("nope", strict)).toBeNull();
  });
  it("caps the list at 12", () => {
    expect(parseTools(Array.from({ length: 20 }, () => ok), strict)).toHaveLength(12);
  });
});

describe("hostAllowed", () => {
  it("allows Technion https hosts only", () => {
    expect(hostAllowed(new URL("https://webwork.technion.ac.il/webwork2/x"), strict)).toBe(true);
    expect(hostAllowed(new URL("http://webwork.technion.ac.il/"), strict)).toBe(false);
    expect(hostAllowed(new URL("https://technion.ac.il.evil.com/"), strict)).toBe(false);
  });
});

describe("autoForm", () => {
  it("reads the LTI launch form, skipping the submit button", () => {
    const html = `<form action="https://webwork.technion.ac.il/webwork2/math104031/?x=1&amp;y=2" method="post" id="ltiLaunchForm">
      <input type="hidden" name="oauth_signature" value="a&#61;b"><input type="hidden" name="user_id" value="7">
      <input type="submit" name="go" value="Press to continue"></form><script>document.getElementById('ltiLaunchForm').submit()</script>`;
    const f = autoForm(html, new URL("https://moodle26.technion.ac.il/mod/lti/launch.php?id=1"));
    expect(f?.action.toString()).toBe("https://webwork.technion.ac.il/webwork2/math104031/?x=1&y=2");
    expect(f?.method).toBe("POST");
    expect(f?.fields).toEqual([
      ["oauth_signature", "a=b"],
      ["user_id", "7"],
    ]);
  });
});

describe("parseSets", () => {
  const page = `<html><nav><a href="/">Home</a></nav>
    <div id="set-list-container" class="list-group">
      <div class="list-group-item"><a href="/webwork2/c/HW1/">HW1 &amp; intro</a> Closed, closes 01.12.2026 @ 23:59</div>
      <div class="list-group-item"><a href="/webwork2/c/HW2/">HW2</a> Open, opens 10.12.2026 @ 08:00, due 22.12.2026 @ 23:59</div>
      <div class="list-group-item"><a href="/webwork2/c/HW3/">HW3</a> Will open on 25.12.2026 @ 10:00. Closes 03/01/2027 at 11:59pm</div>
      <div class="list-group-item"><a href="/webwork2/c/info/">Course info</a> no dates</div>
    </div></html>`;
  it("finds the container and reads each set's open and due times", () => {
    const fragment = setListFragment(page);
    expect(fragment).toMatch(/^<div id="set-list-container"/);
    expect(parseSets(fragment!)).toEqual([
      { name: "HW1 & intro", opensLocal: null, dueLocal: "2026-12-01T23:59" },
      { name: "HW2", opensLocal: "2026-12-10T08:00", dueLocal: "2026-12-22T23:59" },
      { name: "HW3", opensLocal: "2026-12-25T10:00", dueLocal: "2027-01-03T23:59" },
    ]);
  });
  it("returns nothing for a page without a set list", () => {
    expect(setListFragment("<html><p>Not WebWork</p></html>")).toBeNull();
  });
});
