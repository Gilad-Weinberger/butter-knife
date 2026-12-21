import { browser } from "wxt/browser";
import { defineBackground } from "wxt/utils/define-background";
import {
  isExpired,
  isLaunchRequest,
  parseLaunchUrl,
  parseRequest,
  shouldRelaunch,
  tokenLinkFromHeaders,
  type PollResult,
  type Request,
  type Response,
} from "@/lib/capture";

declare const __CFPP_ORIGINS__: string[];
declare const __CFPP_ALLOW_FIXTURE__: boolean;

/**
 * The service worker. It only talks to the Cheesefork++ page (externally_connectable) and only
 * watches the one sign-in tab it opened. State lives in storage.session (memory only, cleared
 * when the browser closes) because MV3 stops the worker whenever it is idle.
 */

interface Attempt {
  tabId: number;
  launchUrl: string;
  startedAt: number;
  relaunches: number;
  result: { state: "link"; link: string } | { state: "closed" } | null;
}

const attemptKey = (id: string) => `attempt:${id}`;
const tabKey = (tabId: number) => `tab:${tabId}`;

async function getAttempt(id: string): Promise<Attempt | null> {
  const got = await browser.storage.session.get(attemptKey(id));
  return (got[attemptKey(id)] as Attempt | undefined) ?? null;
}

async function attemptForTab(tabId: number): Promise<{ id: string; attempt: Attempt } | null> {
  const got = await browser.storage.session.get(tabKey(tabId));
  const id = got[tabKey(tabId)] as string | undefined;
  if (!id) return null;
  const attempt = await getAttempt(id);
  return attempt ? { id, attempt } : null;
}

async function saveAttempt(id: string, attempt: Attempt): Promise<void> {
  await browser.storage.session.set({ [attemptKey(id)]: attempt, [tabKey(attempt.tabId)]: id });
}

async function dropAttempt(id: string, attempt: Attempt): Promise<void> {
  await browser.storage.session.remove([attemptKey(id), tabKey(attempt.tabId)]);
}

async function closeTab(tabId: number): Promise<void> {
  try {
    await browser.tabs.remove(tabId);
  } catch {
    // already closed
  }
}

async function handle(req: Request): Promise<Response> {
  switch (req.type) {
    case "ping":
      return { ok: true, version: browser.runtime.getManifest().version };

    case "capture.start": {
      const launch = parseLaunchUrl(req.launchUrl, { allowFixture: __CFPP_ALLOW_FIXTURE__ });
      if (!launch) return { ok: false, error: "bad_launch_url" };
      const tab = await browser.tabs.create({ url: launch.toString(), active: true });
      if (tab.id === undefined) return { ok: false, error: "internal" };
      const id = crypto.randomUUID();
      await saveAttempt(id, { tabId: tab.id, launchUrl: launch.toString(), startedAt: Date.now(), relaunches: 0, result: null });
      return { ok: true, attemptId: id };
    }

    case "capture.poll": {
      const attempt = await getAttempt(req.attemptId);
      if (!attempt) return { ok: true, state: "unknown" };
      let result: PollResult;
      if (attempt.result) {
        result = attempt.result;
      } else if (isExpired(attempt.startedAt)) {
        result = { state: "timeout" };
        await closeTab(attempt.tabId);
      } else {
        return { ok: true, state: "pending" };
      }
      // A result is handed out once, then forgotten.
      await dropAttempt(req.attemptId, attempt);
      return { ok: true, ...result };
    }

    case "capture.cancel": {
      const attempt = await getAttempt(req.attemptId);
      if (attempt) {
        await dropAttempt(req.attemptId, attempt);
        if (!attempt.result) await closeTab(attempt.tabId);
      }
      return { ok: true, state: "closed" };
    }
  }
}

export default defineBackground(() => {
  const allowed = new Set(__CFPP_ORIGINS__);

  browser.runtime.onMessageExternal.addListener((msg, sender, sendResponse) => {
    const origin = sender.origin ?? (sender.url ? new URL(sender.url).origin : "");
    if (!allowed.has(origin)) {
      sendResponse({ ok: false, error: "forbidden" } satisfies Response);
      return false;
    }
    const req = parseRequest(msg);
    if (!req) {
      sendResponse({ ok: false, error: "bad_request" } satisfies Response);
      return false;
    }
    handle(req)
      .then(sendResponse)
      .catch(() => sendResponse({ ok: false, error: "internal" } satisfies Response));
    return true; // the answer comes asynchronously
  });

  // The launch.php response that carries the token. Observe only: nothing is blocked or changed.
  browser.webRequest.onHeadersReceived.addListener(
    (details) => {
      if (details.tabId < 0 || !isLaunchRequest(details.url)) return undefined;
      const link = tokenLinkFromHeaders(details.responseHeaders);
      if (!link) return undefined;
      void (async () => {
        const found = await attemptForTab(details.tabId);
        if (!found || found.attempt.result) return;
        await saveAttempt(found.id, { ...found.attempt, result: { state: "link", link } });
        await closeTab(details.tabId);
      })();
      return undefined;
    },
    {
      urls: ["https://*.technion.ac.il/admin/tool/mobile/launch.php*", ...(__CFPP_ALLOW_FIXTURE__ ? ["http://localhost/admin/tool/mobile/launch.php*"] : [])],
      types: ["main_frame"],
    },
    ["responseHeaders"],
  );

  // The Technion sign-in sometimes ends on Moodle's home page: open the launch link again.
  browser.tabs.onUpdated.addListener((tabId, info, tab) => {
    if (info.status !== "complete") return;
    void (async () => {
      const found = await attemptForTab(tabId);
      if (!found || found.attempt.result) return;
      if (!shouldRelaunch(tab.url, found.attempt.launchUrl, found.attempt.relaunches)) return;
      await saveAttempt(found.id, { ...found.attempt, relaunches: found.attempt.relaunches + 1 });
      await browser.tabs.update(tabId, { url: found.attempt.launchUrl });
    })();
  });

  browser.tabs.onRemoved.addListener((tabId) => {
    void (async () => {
      const found = await attemptForTab(tabId);
      if (!found || found.attempt.result) return;
      await saveAttempt(found.id, { ...found.attempt, result: { state: "closed" } });
    })();
  });
});
