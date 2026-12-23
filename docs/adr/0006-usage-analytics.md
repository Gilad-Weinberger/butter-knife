# ADR-0006: Usage counts with PostHog, from the server only

Status: accepted (2026-12)

## Context

We want to know which features students use, where they stop during onboarding and what breaks. Students trust us with their coursework, so the counts must not reveal who they are or what they study. The browser talks only to our own server (ADR-0001), and the page's security policy allows nothing else.

## Decision

- **Our server sends the events.** There is no PostHog script, cookie or request in the browser. The browser may report two things to `POST /api/v1/events`: a page's name and an opened side panel.
- **A student is a keyed code.** It is an HMAC of the user id with `ANALYTICS_ID_SECRET`. PostHog never gets a name, email or IP address from us, and we create no person profiles.
- **Values can't carry text.** Only numbers, booleans and short fixed words pass, so titles, notes and links are dropped even if someone passes them by mistake.
- **On by default, with a switch** in Settings → Privacy. If we can't read the choice, we don't send.
- **A notice in the app** tells each student about it until they close it. Counting started before the site had users, so there was no 14 days' wait. Later changes to what is counted need that notice.
- **The PostHog project is in the US.** The account was created there and the owner chose to keep it. The privacy policy says so.

## Consequences

- No session recordings, heatmaps, autocapture or PostHog Web Analytics: they need the browser script.
- Events already sent can't be found again by name. After an account is deleted, nothing links its code to the person.
- Changing `ANALYTICS_ID_SECRET` makes every student look new.
- Counting runs after the response and swallows its errors, so missing events show up only as a warning in the logs.
- A new event or property means updating the privacy policy in both languages if it adds a kind of data.
