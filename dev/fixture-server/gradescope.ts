/**
 * A stand-in Gradescope for the extension's development build (WXT_GRADESCOPE_FIXTURE=1):
 *   /login               a sign-in page with one button (sets a cookie, no password)
 *   /logout              signs out
 *   /account             the course list, or 401 when signed out
 *   /courses/{id}        an assignment table; 7001 is the fake course 990114 with HW 1 split into questions
 * Dates are relative to today, like the other fixtures.
 */
import type { IncomingMessage, ServerResponse } from "node:http";

const COOKIE = "gs_fixture=1";
const DAY = 86_400_000;
const at = (days: number) => `${new Date(Date.now() + days * DAY).toISOString().slice(0, 10)} 23:59:00 +0200`;

function term(): string {
  const d = new Date();
  const m = d.getMonth() + 1;
  if (m >= 10) return `Fall ${d.getFullYear()}`;
  if (m <= 2) return `Winter ${d.getFullYear()}`;
  return `${m <= 7 ? "Spring" : "Summer"} ${d.getFullYear()}`;
}

const box = (id: number, short: string, name: string) => `<a class="courseBox" href="/courses/${id}"><h3 class="courseBox--shortname">${short}</h3><div class="courseBox--name">${name}</div></a>`;

function row(course: string, id: number, title: string, due: number, submitted: boolean): string {
  const name = submitted
    ? `<a href="/courses/${course}/assignments/${id}/submissions/1">${title}</a>`
    : `<button type="button" class="js-submitAssignment" data-assignment-id="${id}">${title}</button>`;
  return `<tr role="row"><th scope="row">${name}</th><td>${submitted ? "Submitted" : "No Submission"}</td><td><time class="submissionTimeChart--releaseDate" datetime="${at(due - 14)}"></time><time class="submissionTimeChart--dueDate" datetime="${at(due)}"></time></td></tr>`;
}

export function handleGradescope(req: IncomingMessage, res: ServerResponse, url: URL): number | false {
  const course = /^\/courses\/(\d+)\/?$/.exec(url.pathname)?.[1];
  if (!course && !["/login", "/logout", "/account"].includes(url.pathname)) return false;
  const html = (status: number, body: string, headers: Record<string, string> = {}) => {
    res.writeHead(status, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", ...headers }).end(`<!doctype html><meta charset="utf-8"><title>Gradescope fixture</title>${body}`);
    return status;
  };
  if (url.pathname === "/login") {
    if (url.searchParams.get("go") !== "1") return html(200, `<h1>Gradescope fixture</h1><a href="/login?go=1">Log in</a>`);
    res.writeHead(302, { location: "/account", "set-cookie": `${COOKIE}; Path=/; HttpOnly` }).end();
    return 302;
  }
  if (url.pathname === "/logout") return html(200, "<p>Signed out</p>", { "set-cookie": `${COOKIE}; Path=/; Max-Age=0` });
  if (!(req.headers.cookie ?? "").includes(COOKIE)) return html(401, "<p>You must be logged in to access this page.</p>");
  if (url.pathname === "/account") {
    return html(200, `<div id="account-show"><h1 class="pageHeading">Your Courses</h1><div class="courseList"><div class="courseList--term">${term()}</div>${box(7001, "990114", "בדיקה: מבוא למדעי המחשב")}${box(7002, "Fixture course", "No number here")}<div class="courseList--term">Spring 2020</div>${box(7003, "Old course", "From another semester")}</div></div>`);
  }
  const rows =
    course === "7001"
      ? [row(course, 1, "HW 1 Q1", 3, true), row(course, 2, "HW 1 Q2", 3, false), row(course, 3, "HW 1 Q3", 3, false), row(course, 4, "Bonus", 9, false)]
      : [row(course!, 11, "Homework 1", 5, false)];
  return html(200, `<h1>${course}</h1><table id="assignments-student-table"><tbody>${rows.join("")}</tbody></table>`);
}
