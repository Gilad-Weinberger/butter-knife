/**
 * A fake Moodle for submitted tracking (dev + e2e only; fake 99xxxx courses, fake token).
 *
 *   GET  /admin/tool/mobile/launch.php?passport=…   303 to the moodlemobile:// link, as real Moodle
 *        answers a signed-in desktop browser (the link is also in the body, as text)
 *   POST /webservice/rest/server.php                answers the read-only functions the app calls
 *   homework (rules, files, uploads, handing in): moodle-homework.ts
 *   GET  /calendar/export_execute.php               the student's calendar (moodle-noa)
 *   GET  /mod/lti/launch.php?id=4101                 the LTI launch form for course 990031's WebWork
 *   POST /webwork2/math990031/                       a fake WebWork set list (dates relative to today)
 *   GET  /webwork2/math990031/grades/                its Grades page: תרגיל 1 10/10, תרגיל 2 60 %, תרגיל 3 none
 *   GET  /webwork2/__grade?pct=80                    (dev) changes תרגיל 2's score, to watch a sync pick it up
 *
 * Event ids match the UIDs in tests/fixtures/ics/moodle-noa.ics.tmpl:
 *   900101 HW 2 (D+3) submitted · 900103 Quiz 3 (D+2) attempted · 900105 Wet HW 1 (D+10) pending
 *   900106 תרגיל 4 (D-2) submitted
 */
import { createHash } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { HOMEWORK_FUNCTIONS, handleHomework, homeworkFunction } from "./moodle-homework";

export const FIXTURE_WS_TOKEN = "c0ffee00".repeat(4);
const USER_ID = 4242;
const FUNCTIONS = [
  "core_webservice_get_site_info",
  "core_calendar_get_calendar_export_token",
  "core_enrol_get_users_courses",
  "mod_lti_get_ltis_by_courses",
  "core_calendar_get_calendar_events",
  "core_calendar_get_action_events_by_timesort",
  "mod_quiz_get_user_attempts",
  ...HOMEWORK_FUNCTIONS,
];
/** תרגיל 2's score on the fake Grades page; GET /webwork2/__grade?pct=N changes it. */
let hw2Pct = 60;

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let data = "";
    req.setEncoding("utf8");
    req.on("data", (c: string) => {
      data += c;
      if (data.length > 100_000) req.destroy();
    });
    req.on("end", () => resolve(data));
    req.on("error", reject);
  });
}

const json = (res: ServerResponse, body: unknown) => res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(body));

function day(offset: number, h: number, m: number): number {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  d.setHours(h, m, 0, 0);
  return Math.floor(d.getTime() / 1000);
}

function events() {
  return [
    { id: 900101, modulename: "assign", eventtype: "due", instance: 11, courseid: 114, timestart: day(3, 23, 59), timesort: day(3, 23, 59) },
    { id: 900103, modulename: "quiz", eventtype: "close", instance: 31, courseid: 31, timestart: day(2, 20, 0), timesort: day(2, 20, 0) },
    { id: 900104, modulename: "lti", eventtype: "due", instance: 41, courseid: 31, timestart: day(6, 23, 0), timesort: day(6, 23, 0) },
    { id: 900105, modulename: "assign", eventtype: "due", instance: 51, courseid: 124, timestart: day(10, 23, 59), timesort: day(10, 23, 59) },
    { id: 900106, modulename: "assign", eventtype: "due", instance: 61, courseid: 141, timestart: day(-2, 23, 59), timesort: day(-2, 23, 59) },
  ];
}

/** "22.12.2026 @ 23:59", N days from today, Jerusalem wall clock (WebWork's format). */
function wwDate(offset: number, hhmm: string): string {
  const d = new Date(Date.now() + offset * 86_400_000);
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Jerusalem", day: "2-digit", month: "2-digit", year: "numeric" }).formatToParts(d);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("day")}.${get("month")}.${get("year")} @ ${hhmm}`;
}

/** Handles the fake Moodle paths; returns false for anything else. */
export async function handleMoodle(req: IncomingMessage, res: ServerResponse, url: URL, origin: string): Promise<number | false> {
  if (url.pathname === "/admin/tool/mobile/launch.php") {
    const passport = url.searchParams.get("passport") ?? "";
    const sig = createHash("md5").update(origin + passport).digest("hex");
    const link = `moodlemobile://token=${Buffer.from(`${sig}:::${FIXTURE_WS_TOKEN}:::fixtureprivatetoken`).toString("base64")}`;
    // Like real Moodle for a signed-in desktop browser: a redirect to the app scheme. The
    // companion extension reads this Location header; the body helps when testing the paste flow.
    res
      .writeHead(303, { location: link, "content-type": "text/html; charset=utf-8", "cache-control": "no-store" })
      .end(`<!doctype html><title>Fixture Moodle</title><p>Location: <code id="launch-link">${link}</code></p>`);
    return 303;
  }
  if (url.pathname === "/mod/lti/launch.php") {
    // Moodle's LTI launch: a form that posts the signed launch to the tool (here: fake WebWork).
    res
      .writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" })
      .end(
        `<!doctype html><form action="${origin}/webwork2/math990031/" method="post" id="ltiLaunchForm">` +
          `<input type="hidden" name="lti_version" value="LTI-1p0"><input type="hidden" name="oauth_signature" value="fixture">` +
          `<input type="submit" value="Press to continue"></form><script>document.getElementById("ltiLaunchForm").submit()</script>`,
      );
    return 200;
  }
  if (url.pathname === "/webwork2/math990031/") {
    res
      .writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "set-cookie": "WeBWorKCourseAuthen.math990031=fixture; Path=/webwork2/; HttpOnly" })
      .end(
        `<!doctype html><title>WeBWorK</title><nav><a href="/webwork2/math990031/grades/">Grades</a></nav><div id="set-list-container" class="list-group">` +
          `<div class="list-group-item"><a href="/webwork2/math990031/HW1/">תרגיל 1</a> Closed, closes ${wwDate(-3, "23:59")}</div>` +
          `<div class="list-group-item"><a href="/webwork2/math990031/HW2/">תרגיל 2</a> Open, opens ${wwDate(-4, "08:00")}, due ${wwDate(5, "23:59")}</div>` +
          `<div class="list-group-item"><a href="/webwork2/math990031/HW3/">תרגיל 3</a> Will open on ${wwDate(6, "08:00")}, closes ${wwDate(13, "23:59")}</div>` +
          `</div>`,
      );
    return 200;
  }
  if (url.pathname === "/webwork2/math990031/grades/") {
    // The real page shows set names with underscores as spaces, plus per-problem columns.
    res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }).end(
      `<!doctype html><title>Grades</title><table class="grade-table">` +
        `<tr><th>Set</th><th>Percent</th><th>Score</th><th>Out Of</th><th>1</th><th>2</th></tr>` +
        `<tr><td><a href="/webwork2/math990031/HW1/">תרגיל 1</a></td><td>100%</td><td>10</td><td>10</td><td>5</td><td>5</td></tr>` +
        `<tr><td><a href="/webwork2/math990031/HW2/">תרגיל 2</a></td><td>${hw2Pct}%</td><td>${hw2Pct / 10}</td><td>10</td><td>5</td><td>.</td></tr>` +
        `</table>`,
    );
    return 200;
  }
  if (url.pathname === "/webwork2/__grade") {
    const pct = Number(url.searchParams.get("pct"));
    if (Number.isInteger(pct) && pct >= 0 && pct <= 100) hw2Pct = pct;
    json(res, { hw2Pct });
    return 200;
  }
  const homework = await handleHomework(req, res, url, FIXTURE_WS_TOKEN);
  if (homework !== false) return homework;
  if (url.pathname === "/webservice/rest/server.php" && req.method === "POST") {
    const form = new URLSearchParams(await readBody(req));
    if (form.get("wstoken") !== FIXTURE_WS_TOKEN) {
      json(res, { exception: "moodle_exception", errorcode: "invalidtoken", message: "Invalid token - token not found" });
      return 200;
    }
    const answer = homeworkFunction(form.get("wsfunction") ?? "", form, origin);
    if (answer === null) return 200; // left hanging, for the "no answer" case
    if (answer !== undefined) {
      json(res, answer);
      return 200;
    }
    switch (form.get("wsfunction")) {
      case "core_webservice_get_site_info":
        json(res, { userid: USER_ID, sitename: "Fixture Moodle", functions: FUNCTIONS.map((name) => ({ name, version: "2026" })) });
        return 200;
      case "core_calendar_get_calendar_export_token":
        json(res, { token: ["fixture", "export"].join("-") });
        return 200;
      case "core_enrol_get_users_courses":
        json(res, [
          { id: 114, shortname: "990114", fullname: "בדיקה: מבוא למדעי המחשב" },
          { id: 31, shortname: "990031", fullname: "בדיקה: חדו\"א" },
          { id: 124, shortname: "990124" },
          { id: 141, shortname: "990141" },
        ]);
        return 200;
      case "mod_lti_get_ltis_by_courses":
        json(res, { ltis: [{ id: 41, coursemodule: 4101, course: 31, name: "WeBWorK" }], warnings: [] });
        return 200;
      case "core_calendar_get_calendar_events":
        json(res, { events: events(), warnings: [] });
        return 200;
      case "core_calendar_get_action_events_by_timesort": {
        const pending = events().filter((e) => e.id === 900105);
        json(res, { events: pending, firstid: pending[0]?.id ?? 0, lastid: pending.at(-1)?.id ?? 0 });
        return 200;
      }
      case "mod_quiz_get_user_attempts":
        json(res, { attempts: form.get("quizid") === "31" ? [{ id: 1, state: "finished" }] : [], warnings: [] });
        return 200;
      default:
        json(res, { exception: "dml_missing_record_exception", errorcode: "invalidrecord", message: "Can't find data record in database table external_functions." });
        return 200;
    }
  }
  return false;
}
