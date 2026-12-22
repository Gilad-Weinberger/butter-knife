/**
 * A stand-in CheeseFork for the extension's development build (WXT_CHEESEFORK_FIXTURE=1), with the
 * parts of the real page the extension touches:
 *   /cheesefork?semester=202601       the schedule page; signed out until "כניסה" is clicked (a cookie)
 *   /cheesefork/logout                signs out
 *   /cheesefork/mode/{empty|normal}   an empty schedule, or back to the usual one (a cookie)
 *   /cheesefork-files/{user}/{file}.ics is served by server.ts (cheesefork.ics)
 */
import type { IncomingMessage, ServerResponse } from "node:http";

function fileName(semester: string): string {
  const year = Number(semester.slice(0, 4));
  if (semester.endsWith("01")) return `winter-${year}-${year + 1}`;
  return `${semester.endsWith("02") ? "spring" : "summer"}-${year + 1}`;
}

export function handleCheesefork(req: IncomingMessage, res: ServerResponse, url: URL, origin: string): number | false {
  if (url.pathname !== "/cheesefork" && !url.pathname.startsWith("/cheesefork/")) return false;
  const html = (body: string, headers: Record<string, string> = {}) => {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", ...headers }).end(`<!doctype html><meta charset="utf-8"><title>CheeseFork fixture</title>${body}`);
    return 200;
  };
  if (url.pathname === "/cheesefork/logout") return html("<p>Signed out</p>", { "set-cookie": "cf_fixture=; Path=/; Max-Age=0" });
  const mode = /^\/cheesefork\/mode\/(empty|normal)$/.exec(url.pathname)?.[1];
  if (mode) return html(`<p>${mode}</p>`, { "set-cookie": `cf_mode=${mode}; Path=/` });
  const semester = /^\d{4}0[1-3]$/.exec(url.searchParams.get("semester") ?? "")?.[0] ?? "202601";
  const link = `${origin}/cheesefork-files/fixtureUser1/${fileName(semester)}.ics`;
  const empty = (req.headers.cookie ?? "").includes("cf_mode=empty");
  return html(`<style>.d-none{display:none}</style>
<div id="page-loader">Loading…</div>
<ul><li id="top-navbar-login" class="d-none"><a href="#">כניסה</a></li><li id="top-navbar-logout" class="d-none"><a href="#">יציאה</a></li><li id="top-navbar-export"><a href="#">ייצוא</a></li></ul>
<div id="dialogs"></div>
<script>
const $ = (id) => document.getElementById(id);
const signedIn = () => document.cookie.includes("cf_fixture=1");
function show() {
  $("top-navbar-login").classList.toggle("d-none", signedIn());
  $("top-navbar-logout").classList.toggle("d-none", !signedIn());
  $("page-loader").style.display = "block";
  setTimeout(() => { $("page-loader").style.display = "none"; }, 600);
}
$("top-navbar-login").onclick = (e) => { e.preventDefault(); document.cookie = "cf_fixture=1; path=/"; show(); };
$("top-navbar-export").onclick = (e) => {
  e.preventDefault();
  if (!signedIn()) { document.title = "DOWNLOADED"; return; }
  const dialog = (inner) => { $("dialogs").innerHTML = '<div class="modal bootstrap-dialog"><div class="bootstrap-dialog-message">' + inner + "</div></div>"; };
  if (${empty}) return dialog("המערכת ריקה");
  dialog('<span class="calendar-link-placeholder">מעדכן את הקובץ בשרת...</span>');
  setTimeout(() => { document.querySelector(".calendar-link-placeholder").innerHTML = '<a target="_blank" href="${link}">לחצו כאן להורדה</a>'; }, 700);
};
show();
</script>`);
}
