import { describe, expect, it } from "vitest";
import { parseRequest } from "../lib/capture";
import { cheeseforkFileName, cheeseforkPage, readCheeseforkLink } from "../lib/cheesefork";

const strict = { allowFixture: false };
const LINK = "https://files.cheesefork.cf/AbC123def456/winter-2026-2027.ics";

describe("CheeseFork link", () => {
  it("names the semester's page and file like CheeseFork does", () => {
    expect(cheeseforkPage("202601")).toBe("https://cheesefork.cf/?semester=202601");
    expect(cheeseforkFileName("202601")).toBe("winter-2026-2027.ics");
    expect(cheeseforkFileName("202602")).toBe("spring-2027.ics");
    expect(cheeseforkFileName("202603")).toBe("summer-2027.ics");
    expect(cheeseforkFileName("2026")).toBeNull();
  });
  it("takes only the asked semester's link", () => {
    expect(readCheeseforkLink(LINK, "202601", strict)).toEqual({ state: "link", link: LINK });
    expect(readCheeseforkLink(LINK, "202602", strict)).toEqual({ state: "other_semester" });
  });
  it("refuses other sites, schemes and shapes", () => {
    for (const bad of [
      LINK.replace("https:", "http:"),
      LINK.replace("files.cheesefork.cf", "files.cheesefork.cf.evil.com"),
      LINK.replace("files.", ""),
      `${LINK}?x=1`,
      LINK.replace("AbC123def456/", ""),
      LINK.replace(".ics", ".html"),
      42,
    ])
      expect(readCheeseforkLink(bad, "202601", strict)).toBeNull();
  });
  it("accepts the fixture only when allowed", () => {
    const fixture = "http://localhost:4010/cheesefork-files/fixtureUser1/winter-2026-2027.ics";
    expect(readCheeseforkLink(fixture, "202601", strict)).toBeNull();
    expect(readCheeseforkLink(fixture, "202601", { allowFixture: true })).toMatchObject({ state: "link" });
  });
  it("needs a real semester code in the request", () => {
    expect(parseRequest({ type: "cheesefork.start", semester: "202601" })).toEqual({ type: "cheesefork.start", semester: "202601" });
    expect(parseRequest({ type: "cheesefork.start", semester: "202604" })).toBeNull();
    expect(parseRequest({ type: "cheesefork.start" })).toBeNull();
  });
});
