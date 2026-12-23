# ADR-0005: The MCP server for Claude

Status: accepted (2026-12)

## Context

Students want to ask Claude about their week and have it plan work. Claude connects to outside services over MCP, signed in with OAuth. An access token from Supabase's OAuth server is a normal user token with a `client_id` claim added: on its own it can do everything the student can, including on the Data API.

## Decision

- **A route in this app, `/api/mcp`.** Tools call the existing services with the student's session, so the rules are the website's rules. It is stateless and uses `@modelcontextprotocol/server`. The extension is not involved.
- **Supabase's OAuth server signs students in.** We only build the approval page (`/oauth/consent`). Apps register themselves and choose their own name, so we approve by return address: `claude.ai`'s, or a local port for Claude Code (`shared/domain/oauth-clients.ts`).
- **`client_id` separates the two kinds of token everywhere.** `/api/mcp` takes only tokens that have it, from the `Authorization` header. The website's API takes only tokens that don't, from cookies.
- **The database enforces the same limits.** Restrictive RLS policies apply only to app tokens: no deletes, writes to four tables, nothing from the community tables. A trigger caps changed rows. So a token taken out of Claude and used directly on Supabase gains almost nothing.
- **Disconnect is immediate.** Tokens last an hour, so our server and every policy also check that the app's session still exists.
- **Limits are per student and fail closed.** The website's limiter lets requests through when the counter fails; this one refuses. They are not per IP, because Claude's traffic shares addresses.
- **Claude is not in `PLUGIN_IDS`.** It has no feed, and that list drives onboarding.

## Consequences

- A new table needs an app-token policy. Without one, an app token gets whatever the table's normal policies give the student.
- A new `security definer` function granted to `authenticated` must check `private.is_app_token()` or `private.app_token_alive()` itself: RLS doesn't apply inside it.
- A new tool goes through `addTool` / `runTool`, and into the exact list in `tests/unit/mcp.test.ts`.
- Supabase's OAuth server is in beta. If it changes, the approval page and `server/services/oauth.service.ts` are the parts affected.
- Assignment text can try to steer Claude. We mark it as data, and the limits contain the damage, but wrong edits remain possible.
