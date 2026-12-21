# ADR-0004: The companion Chrome extension

Status: accepted (2026-12)

## Context

Connecting Moodle's submitted tracking means getting the `moodlemobile://token=…` link that Moodle's mobile sign-in (`launch.php`) answers with. A browser can't follow that scheme, so without help the student opens DevTools, reopens the link and copies response headers: 5 steps, and the most common place onboarding fails. WebWork and GR++ need the student's signed-in browser session or a calendar link they have to find. PRD §9.10 planned a companion extension for this.

## Decision

- **Same repo, separate package.** `extension/` is a WXT (Manifest V3, TypeScript) package with its own `package.json`, build and tests. It is excluded from the Next app's `tsconfig`, ESLint and `next build`. Root scripts: `ext:install`, `ext:build` (production), `ext:build:dev` (also talks to the local dev servers and the fixture Moodle), `ext:test`, `ext:typecheck`. Shared code can come from `../shared` (as `@shared/*`), never from `server/**` or `app/**`.
- **Two ways to install, one codebase.**
  - *Local (developers):* `npm run ext:build:dev` → load `extension/.output/chrome-mv3-dev` unpacked. `manifest.key` (public key, in `extension/lib/config.ts`) pins the ID `ilidipjekbndnjeodfdabdailikhdlhf`. The private key is never in the repo.
  - *Chrome Web Store (everyone else):* `npm run ext:zip:store` with `WXT_CFPP_ORIGINS=https://<deployed origin>` (environment or `extension/.env.store`, which is git-ignored) builds a zip with no `key` field, because the store assigns its own ID and refuses one. It only talks to https origins and never accepts the fixture Moodle.
  - The app talks to every ID in `NEXT_PUBLIC_CFPP_EXTENSION_ID` (comma separated: put the store ID there) plus the local ID, which is always included. When both are installed, the first listed (the store copy) wins. `NEXT_PUBLIC_CFPP_EXTENSION_STORE_URL` makes "Get the extension" open the store listing. Without it, the button opens the unpacked-install guide at `/app/extension`.
- **The page talks to the extension, not the reverse.** The app calls `chrome.runtime.sendMessage(EXTENSION_ID, …)` (`lib/extension/bridge.ts`). `externally_connectable` lists only our origins (`WXT_CFPP_ORIGINS` at build time; the local dev servers by default). The worker also checks `sender.origin` against the exact list. Chrome doesn't even expose `chrome.runtime` to other sites.
- **Moodle capture reuses the server flow unchanged.** The page gets the launch link from `POST /api/v1/moodle-status/start` and sends `capture.start {launchUrl}`. The extension accepts only `https://moodleNN.technion.ac.il/admin/tool/mobile/launch.php` with a passport and `urlscheme=moodlemobile`. It opens the link in a tab and observes (never blocks or changes) `webRequest.onHeadersReceived` for that tab. When the `Location` header is a `moodlemobile://token=…` link, it closes the tab. The page polls `capture.poll` every 1.5 s, gets the link once, and posts it to `POST /api/v1/moodle-status/finish` as if pasted. The server still checks the signature against the passport in its cookie, so a link from any other sign-in is refused.
- **MV3 worker lifetime.** The worker stops when idle, so the attempt lives in `chrome.storage.session` (memory only) and the page polls instead of waiting on one long message. An attempt times out after 9 minutes, below the server's 10-minute attempt cookie. If the Technion sign-in lands on Moodle's home page instead of `launch.php`, the extension reopens the launch link (at most twice).
- **What the extension keeps:** nothing. The link is held in session storage until it is read once, then deleted. No cookies, passwords or pages are read. Permissions: `webRequest`, `storage`, hosts `https://*.technion.ac.il/*`.
- **Onboarding** asks "with or without the extension?" after CheeseFork (`components/onboarding/steps.ts`, saved in `prefs.onboardingPath`). "Without" is the existing Moodle step. Settings uses the automatic connect when the extension answers a ping.

## Later (separate gates, see the plan)

- WebWork: the server first tries Moodle's LTI launch with the student's WS token. Only if that fails does the extension fetch WebWork in the background and push sets to an authenticated `/api/v1/ingest/extension` endpoint with its own revocable token (a migration).
- GR++: the server polls the calendar ICS. The extension fills the link in only if grades.cs shows it.

## Consequences

- Students on Chrome/Edge desktop connect Moodle with one sign-in. Everyone else keeps the manual flow.
- Until the Chrome Web Store listing exists, the extension is loaded unpacked (`/app/extension` explains how). Publishing is the owner's step.
- The fixture `launch.php` now answers `303` with the `Location` header, like real Moodle.
