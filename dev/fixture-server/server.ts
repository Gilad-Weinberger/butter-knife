/**
 * Local feed server for development and tests (npm run fixtures → http://localhost:4010).
 * Serves tests/fixtures/ics/*: templates (*.ics.tmpl) are rendered with dates
 * relative to today on every request, so editing a file changes the next poll.
 *
 *   /moodle-noa.ics      Moodle export (noa)
 *   /moodle-amit.ics     same course, HW 2 has a personal extension
 *   /cheesefork.ics      weekly lessons + an exam
 *   /empty.ics           a valid, empty calendar
 *   /login-page.ics      an HTML login page (expired token)
 *   /status/500.ics      an upstream error
 *   /cal/{uid}/{pw}      GR++ calendar (grpp.ics); /cal/expired/{pw} answers "icspasswordexpired"
 *   /grpp/settings       a fake GR++ Settings → Auto-update page showing the calendar link
 *   /login, /account, /courses/{id}  a stand-in Gradescope for the extension: see gradescope.ts
 *   /cheesefork          a stand-in CheeseFork for the extension: see cheesefork.ts
 *   Moodle sign-in, web service and calendar export for submitted tracking: see moodle-ws.ts
 * Only the fixture server's own origin is allowed by the app, and only when APP_ENV=development.
 */
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import path from "node:path";
import { handleCheesefork } from "./cheesefork";
import { handleGradescope } from "./gradescope";
import { handleMoodle } from "./moodle-ws";
import { renderTemplate } from "./render";

const PORT = Number(process.env.FIXTURES_PORT ?? 4010);
const DIR = path.resolve(process.cwd(), "tests/fixtures/ics");

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://localhost:${PORT}`);
  const baseName = url.pathname.replace(/^\/+/, "");
  const log = (status: number) => console.log(new Date().toISOString(), req.method, url.pathname, status);
  try {
    const moodle = await handleMoodle(req, res, url, `http://localhost:${PORT}`);
    if (moodle !== false) return log(moodle);
    const gradescope = handleGradescope(req, res, url);
    if (gradescope !== false) return log(gradescope);
    const cheesefork = handleCheesefork(req, res, url, `http://localhost:${PORT}`);
    if (cheesefork !== false) return log(cheesefork);
    if (url.pathname === "/grpp/settings") {
      // A fake GR++ Settings → Auto-update page: the calendar link at the bottom, added a moment
      // after load (like a page that renders late), for the extension's GR++ page script.
      const link = `http://localhost:${PORT}/cal/fixture/secret`;
      res
        .writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" })
        .end(
          `<!doctype html><meta charset="utf-8"><title>GR++ fixture</title><h1>הגדרות · עדכון אוטומטי</h1><p>…</p><div id="cal"></div>` +
            `<script>setTimeout(()=>{document.getElementById("cal").innerHTML='<input readonly value="${link}">'},500)</script>`,
        );
      return log(200);
    }
    let name = baseName;
    if (/^\/cheesefork-files\/[\w-]+\/[a-z0-9-]+\.ics$/.test(url.pathname)) name = "cheesefork.ics";
    if (url.pathname === "/calendar/export_execute.php") name = "moodle-noa.ics";
    // GR++ calendar: /cal/{uid}/{password}. uid "expired" answers with GR++'s expiry marker.
    const grpp = /^\/cal\/([^/]+)\/[^/]+\/?$/.exec(url.pathname);
    if (grpp?.[1] === "expired") {
      res.writeHead(200, { "content-type": "text/plain; charset=utf-8" }).end("icspasswordexpired");
      return log(200);
    }
    if (grpp) name = "grpp.ics";
    const status = /^status\/(\d{3})\.ics$/.exec(name);
    if (status) {
      res.writeHead(Number(status[1]), { "content-type": "text/plain" }).end("fixture error");
      return log(Number(status[1]));
    }
    if (!/^[a-z0-9-]+\.ics$/.test(name)) {
      res.writeHead(404).end();
      return log(404);
    }
    if (name === "login-page.ics") {
      const html = await readFile(path.join(DIR, "login-page.html"), "utf8");
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(html);
      return log(200);
    }
    let body: string;
    try {
      body = renderTemplate(await readFile(path.join(DIR, `${name}.tmpl`), "utf8"));
    } catch {
      body = await readFile(path.join(DIR, name), "utf8");
    }
    res.writeHead(200, { "content-type": "text/calendar; charset=utf-8", "cache-control": "no-store" }).end(body.replace(/\r?\n/g, "\r\n"));
    log(200);
  } catch {
    res.writeHead(404).end();
    log(404);
  }
});

server.listen(PORT, "127.0.0.1", () => console.log(`fixture feeds on http://localhost:${PORT}`));
