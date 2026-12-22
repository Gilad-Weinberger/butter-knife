import { describe, expect, it } from "vitest";
import { ATTEMPT_TTL_MS, findGrppLink, grppHomeworkUrl, grppSession, isExpired, parseGrppLink, parseLaunchUrl, parseRequest, shouldRelaunch, tokenLinkFromHeaders } from "../lib/capture";
import { appOrigins, toMatchPattern } from "../lib/config";

const PASSPORT = "0123456789abcdef0123456789abcdef";
const LAUNCH = `https://moodle26.technion.ac.il/admin/tool/mobile/launch.php?service=moodle_mobile_app&passport=${PASSPORT}&urlscheme=moodlemobile`;

describe("parseLaunchUrl", () => {
  const strict = { allowFixture: false };
  it("accepts a real Moodle launch link", () => {
    expect(parseLaunchUrl(LAUNCH, strict)?.hostname).toBe("moodle26.technion.ac.il");
  });
  it("refuses other hosts, paths, schemes and ports", () => {
    expect(parseLaunchUrl(LAUNCH.replace("moodle26", "evil"), strict)).toBeNull();
    expect(parseLaunchUrl(LAUNCH.replace("technion.ac.il", "technion.ac.il.evil.com"), strict)).toBeNull();
    expect(parseLaunchUrl(LAUNCH.replace("launch.php", "launch2.php"), strict)).toBeNull();
    expect(parseLaunchUrl(LAUNCH.replace("https:", "http:"), strict)).toBeNull();
    expect(parseLaunchUrl(LAUNCH.replace("ac.il/", "ac.il:8443/"), strict)).toBeNull();
    expect(parseLaunchUrl(LAUNCH.replace("https://", "https://a:b@"), strict)).toBeNull();
  });
  it("needs a passport and the moodlemobile scheme", () => {
    expect(parseLaunchUrl(LAUNCH.replace(PASSPORT, ""), strict)).toBeNull();
    expect(parseLaunchUrl(LAUNCH.replace("urlscheme=moodlemobile", "urlscheme=evil"), strict)).toBeNull();
  });
  it("accepts the fixture only when allowed", () => {
    const fixture = LAUNCH.replace("https://moodle26.technion.ac.il", "http://localhost:4010");
    expect(parseLaunchUrl(fixture, strict)).toBeNull();
    expect(parseLaunchUrl(fixture, { allowFixture: true })).not.toBeNull();
  });
  it("refuses non-strings", () => {
    expect(parseLaunchUrl(42, strict)).toBeNull();
    expect(parseLaunchUrl("not a url", strict)).toBeNull();
  });
});

describe("tokenLinkFromHeaders", () => {
  it("finds the moodlemobile link in Location, any case", () => {
    expect(tokenLinkFromHeaders([{ name: "Content-Type", value: "text/html" }, { name: "location", value: "moodlemobile://token=YWJjOjo6ZGVm" }])).toBe(
      "moodlemobile://token=YWJjOjo6ZGVm",
    );
  });
  it("ignores other redirects", () => {
    expect(tokenLinkFromHeaders([{ name: "Location", value: "https://moodle26.technion.ac.il/login/index.php" }])).toBeNull();
    expect(tokenLinkFromHeaders([{ name: "Location", value: "moodlemobile://token=abc<script>" }])).toBeNull();
    expect(tokenLinkFromHeaders(undefined)).toBeNull();
  });
});

describe("shouldRelaunch", () => {
  it("reopens launch.php from a signed-in Moodle page, at most twice", () => {
    expect(shouldRelaunch("https://moodle26.technion.ac.il/my/", LAUNCH, 0)).toBe(true);
    expect(shouldRelaunch("https://moodle26.technion.ac.il/my/", LAUNCH, 2)).toBe(false);
  });
  it("waits on login pages, other sites and launch.php itself", () => {
    expect(shouldRelaunch("https://moodle26.technion.ac.il/login/index.php", LAUNCH, 0)).toBe(false);
    expect(shouldRelaunch("https://moodle26.technion.ac.il/auth/oidc/", LAUNCH, 0)).toBe(false);
    expect(shouldRelaunch("https://login.microsoftonline.com/x", LAUNCH, 0)).toBe(false);
    expect(shouldRelaunch(LAUNCH, LAUNCH, 0)).toBe(false);
    expect(shouldRelaunch(undefined, LAUNCH, 0)).toBe(false);
  });
});

describe("isExpired", () => {
  it("expires after the TTL, which stays under the server's 10 minutes", () => {
    expect(ATTEMPT_TTL_MS).toBeLessThan(10 * 60 * 1000);
    expect(isExpired(0, ATTEMPT_TTL_MS)).toBe(false);
    expect(isExpired(0, ATTEMPT_TTL_MS + 1)).toBe(true);
  });
});

describe("parseRequest", () => {
  it("accepts the known messages only", () => {
    expect(parseRequest({ type: "ping" })).toEqual({ type: "ping" });
    expect(parseRequest({ type: "capture.start", launchUrl: LAUNCH })).toEqual({ type: "capture.start", launchUrl: LAUNCH });
    const id = "4f8a2c1e-0000-4000-8000-000000000000";
    expect(parseRequest({ type: "capture.poll", attemptId: id })).toEqual({ type: "capture.poll", attemptId: id });
    expect(parseRequest({ type: "capture.poll", attemptId: "x" })).toBeNull();
    expect(parseRequest({ type: "eval" })).toBeNull();
    expect(parseRequest(null)).toBeNull();
  });
});

describe("config", () => {
  it("defaults to the dev servers and turns origins into port-less match patterns", () => {
    expect(appOrigins(undefined)).toEqual(["http://localhost:3000", "http://localhost:3100"]);
    expect(appOrigins("https://cfpp.example/, https://cfpp.example")).toEqual(["https://cfpp.example"]);
    expect(toMatchPattern("http://localhost:3100")).toBe("http://localhost/*");
  });
});

describe("opening an assignment", () => {
  const COURSE = "https://grades.cs.technion.ac.il/02340129/202601/";
  it("accepts only a grades.cs course link", () => {
    expect(parseRequest({ type: "grpp.open", url: COURSE })).toEqual({ type: "grpp.open", url: COURSE });
    for (const url of [undefined, "https://grades.cs.technion.ac.il/", `${COURSE}hw.html`, `${COURSE}?x=1`, "https://grades.cs.technion.ac.il/cal/1/2", COURSE.replace("https", "http"), COURSE.replace(".ac.il", ".ac.il.evil.example")])
      expect(parseRequest({ type: "grpp.open", url })).toBeNull();
  });
  it("reads the session from grades.cs addresses only, and opens the homework page with it", () => {
    expect(grppSession(`${COURSE}news.html?a=1&COOKIE=ab%2Bc+d#x`)).toBe("ab%2Bc+d");
    expect(grppHomeworkUrl(COURSE, "ab%2Bc+d")).toBe(`${COURSE}hw.html?COOKIE=ab%2Bc+d`);
    for (const url of [undefined, COURSE, `${COURSE}?COOKIE=`, "https://evil.example/?COOKIE=x", "http://grades.cs.technion.ac.il/?COOKIE=x"]) expect(grppSession(url)).toBeNull();
  });
  it("needs a launch link and a set name for WeBWorK", () => {
    const req = { type: "webwork.open", launchUrl: "https://moodle26.technion.ac.il/mod/lti/launch.php?id=1", setName: "HW04" };
    expect(parseRequest(req)).toEqual(req);
    expect(parseRequest({ ...req, setName: undefined })).toBeNull();
  });
});

describe("GR++ link", () => {
  const strict = { allowFixture: false };
  const LINK = "https://grades.cs.technion.ac.il/cal/123456789/s3cr%40t";
  it("accepts only a GR++ calendar link", () => {
    expect(parseGrppLink(LINK, strict)).toBe(LINK);
    expect(parseGrppLink(` ${LINK}/ `, strict)).toBe(`${LINK}/`);
    expect(parseGrppLink("https://grades.cs.technion.ac.il/settings", strict)).toBeNull();
    expect(parseGrppLink("https://evil.example/cal/1/2", strict)).toBeNull();
    expect(parseGrppLink("http://grades.cs.technion.ac.il/cal/1/2", strict)).toBeNull();
    expect(parseGrppLink("http://localhost:4010/cal/fixture/secret", strict)).toBeNull();
    expect(parseGrppLink("http://localhost:4010/cal/fixture/secret", { allowFixture: true })).not.toBeNull();
  });
  it("finds the link in page text, HTML or field values", () => {
    expect(findGrppLink(["Settings", `<input value="${LINK}">`], strict)).toBe(LINK);
    expect(findGrppLink([`Your calendar: ${LINK} (keep it private)`], strict)).toBe(LINK);
    expect(findGrppLink(["no link here", "https://grades.cs.technion.ac.il/cal/only"], strict)).toBeNull();
  });
  it("parses the start message", () => {
    expect(parseRequest({ type: "grpp.start" })).toEqual({ type: "grpp.start" });
    expect(parseRequest({ type: "config.set", semester: "202601" })).toEqual({ type: "config.set", semester: "202601", gradescope: false });
    expect(parseRequest({ type: "config.set", semester: "202604" })).toBeNull();
    expect(parseRequest({ type: "config.set" })).toBeNull();
  });
});
