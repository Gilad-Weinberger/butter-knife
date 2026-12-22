import { browser } from "wxt/browser";
import { defineContentScript } from "wxt/utils/define-content-script";
import type { CheeseforkReport } from "@/lib/cheesefork";

const WATCH_MS = 10 * 60 * 1000;
const LOOK_EVERY_MS = 400;
/** The schedule must look loaded this many times in a row before Export is pressed. */
const STEADY_LOOKS = 3;
const EXPORT_TIMEOUT_MS = 40_000;

const LINK = '.bootstrap-dialog .calendar-link-placeholder a[href]';
/** The whole message of CheeseFork's "the schedule is empty" window. */
const EMPTY_TEXT = "המערכת ריקה";

/**
 * On CheeseFork, and only in the tab a Cheesefork++ "get the link" request opened (the worker
 * says so): waits until the student is signed in and their schedule has loaded, opens the Export
 * window like they would, and hands the calendar link in it to the worker, which closes the tab.
 * Signed out, it only waits: Export would download a file instead. Sign-in details and browser
 * storage are never read. (wxt.config.ts adds the fixture page to `matches` in development.)
 */
export default defineContentScript({
  matches: ["https://cheesefork.cf/*"],
  runAt: "document_idle",
  async main() {
    const asked: unknown = await browser.runtime.sendMessage({ type: "cheesefork.asked" }).catch(() => false);
    if (asked !== true) return;

    const started = Date.now();
    let steady = 0;
    let exportedAt: number | null = null;

    const report = (msg: CheeseforkReport) => {
      clearInterval(timer);
      void browser.runtime.sendMessage(msg).catch(() => undefined);
    };

    const loaded = () => {
      const loader = document.getElementById("page-loader");
      const logout = document.getElementById("top-navbar-logout");
      return Boolean(loader && getComputedStyle(loader).display === "none" && logout && !logout.classList.contains("d-none"));
    };

    const look = () => {
      if (exportedAt === null) {
        if (Date.now() - started > WATCH_MS) return clearInterval(timer);
        steady = loaded() ? steady + 1 : 0;
        const button = document.querySelector<HTMLElement>("#top-navbar-export a");
        if (steady < STEADY_LOOKS || !button) return;
        exportedAt = Date.now();
        button.click();
        return;
      }
      // The link shows up only after CheeseFork has saved the file.
      const link = document.querySelector<HTMLAnchorElement>(LINK)?.href;
      if (link) return report({ type: "cheesefork.found", link });
      const messages = [...document.querySelectorAll(".bootstrap-dialog-message")].map((el) => el.textContent?.trim());
      if (messages.includes(EMPTY_TEXT)) return report({ type: "cheesefork.none", reason: "empty" });
      if (Date.now() - exportedAt > EXPORT_TIMEOUT_MS) report({ type: "cheesefork.none", reason: "failed" });
    };
    const timer = setInterval(look, LOOK_EVERY_MS);
  },
});
