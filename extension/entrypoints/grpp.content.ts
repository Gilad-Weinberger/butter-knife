import { browser } from "wxt/browser";
import { defineContentScript } from "wxt/utils/define-content-script";
import { findGrppLink, grppSession } from "@/lib/capture";

declare const __BUTTERKNIFE_ALLOW_FIXTURE__: boolean;

const WATCH_MS = 10 * 60 * 1000;

/**
 * On GR++ pages: looks for the student's calendar link (Settings → Auto-update shows it at the
 * bottom of the page) and hands it to the background worker, which keeps it only when the tab
 * was opened by a Butterknife "get the link" request, and closes the tab. When the student clicks
 * "Open in grades.cs", the worker also asks for one signed-in link of this page, to open the
 * homework page with it in this browser. Nothing else on the page is read or sent. (wxt.config.ts adds the fixture page to `matches` in development.)
 */
export default defineContentScript({
  matches: ["https://grades.cs.technion.ac.il/*"],
  runAt: "document_idle",
  main() {
    // Only our own worker can send this (tabs.sendMessage); the link never goes to the web app.
    browser.runtime.onMessage.addListener((msg, sender, sendResponse) => {
      if (sender.id !== browser.runtime.id || (msg as { type?: unknown } | null)?.type !== "grpp.link") return;
      sendResponse([...document.links].map((a) => a.href).find((href) => grppSession(href)) ?? null);
    });

    let sent = false;
    const look = () => {
      if (sent) return;
      const fields = [...document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea")].map((el) => el.value);
      const link = findGrppLink([document.body?.innerText ?? "", ...fields, document.documentElement.outerHTML], { allowFixture: __BUTTERKNIFE_ALLOW_FIXTURE__ });
      if (!link) return;
      sent = true;
      observer.disconnect();
      void browser.runtime.sendMessage({ type: "grpp.found", link }).catch(() => undefined);
    };
    let pending: ReturnType<typeof setTimeout> | undefined;
    const observer = new MutationObserver(() => {
      if (pending) return;
      pending = setTimeout(() => {
        pending = undefined;
        look();
      }, 300);
    });
    observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true, characterData: true });
    setTimeout(() => observer.disconnect(), WATCH_MS);
    look();
  },
});
