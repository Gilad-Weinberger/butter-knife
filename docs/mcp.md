# Claude connection (MCP server)

Students can connect Claude to their own Cheesefork++ account. Claude can then read their assignments and calendar, and add or edit tasks, work blocks, progress and notes. Why it is built this way: [adr/0005-mcp-server.md](adr/0005-mcp-server.md).

## Connecting

Settings → Plugins → Claude shows the address, `https://cheesefork-plus-plus.vercel.app/api/mcp`: always the live site, also when the page is opened locally (`shared/site.ts`).

- **Claude (web, desktop, phone):** Settings → Connectors → add a custom connector → paste the address → Connect → sign in → Allow.
- **Claude Code:** `claude mcp add --transport http cheesefork https://cheesefork-plus-plus.vercel.app/api/mcp`, then `/mcp` to sign in.

Disconnect in Settings → Plugins → Claude. It takes effect on the next request.

## Tools

| Tool | Does | Changes data |
|---|---|---|
| `list_assignments` | Assignments and tasks, with filters, plus today's focus | no |
| `get_assignment` | One item: description, notes, blocks, date changes | no |
| `get_schedule` | Calendar for up to 31 days | no |
| `list_courses` | This semester's courses | no |
| `find_free_time` | Free slots before a deadline | no |
| `update_progress` | Status, progress, hours estimate | yes |
| `create_task`, `update_task` | Personal tasks | yes |
| `plan_work`, `update_work_block` | Work blocks | yes |
| `add_note` | Adds text to the end of the notes | yes |

Nothing deletes, hides an assignment, or touches the account, courses or connections. Feedback, questions and notifications are out of reach too: the database refuses them to connected apps.

## Limits, per student

All apps a student connects share these.

| What | Limit |
|---|---|
| Tool calls | 30 / minute, 300 / day |
| Changes | 15 / minute, 60 / day |
| Requests | 60 / minute |
| Rows changed (counted in the database) | 60 / minute, 300 / day |
| Request size | 32 KB |
| Schedule range | 31 days |
| One answer | 30 items, 20,000 characters |
| One tool call | 10 seconds |
| Added note | 2,000 characters |
| Approval page | 10 requests / 10 minutes |

The numbers are in `server/mcp/limits.ts`; the row limits are in `supabase/migrations/20261223120000_app_token_limits.sql`. If the counter can't be read, requests are refused.

Windows are fixed, so a burst around a reset can reach twice a limit. Reads made directly on Supabase with an extracted token are not counted, but see only that student's own data.

## Switches

In `app_config` (cached for 60 seconds):

| Key | Effect |
|---|---|
| `mcp_paused` = `true` | Emergency stop: every request from every connected app gets 503 |
| `flags.claude` = `true` | Shows Claude in the plugin list. Without it the page is reachable only at `/app/settings#plugins/claude` |

To stop new connections as well, turn off Supabase → Authentication → OAuth Server.

## Setup (once per Supabase project)

1. Apply the migration **before** turning the OAuth server on. Without it an app token can do everything the student can.
2. Deploy the app.
3. Supabase → Authentication → URL Configuration: the Site URL is the app's address.
4. Supabase → Authentication → OAuth Server: enable it, set the authorization path to `/oauth/consent`, allow dynamic client registration.
5. Signing keys must be asymmetric (ES256): Supabase → Settings → JWT Keys.

## Troubleshooting

| Symptom | Cause |
|---|---|
| Claude can't find the sign-in | `GET /api/mcp` must answer 401 with `WWW-Authenticate`, and `resource` in `/api/mcp/metadata` must equal the entered address exactly. Check `NEXT_PUBLIC_APP_URL` |
| The approval page opens on the wrong site | Site URL in Supabase |
| "This request has expired" | Requests are good for 10 minutes and one use. Press Connect again |
| "This app can't be connected" | The return address isn't in `shared/domain/oauth-clients.ts` |
| Claude Code fails after approval because of its changing local port | Connect with a fixed port: add `--callback-port 3118` to the command |
| 503 on every request | `mcp_paused`, or `SUPABASE_SECRET_KEY` is missing (the counters need it) |

Logs: `mcp.tool` has the tool, a hashed student id, the outcome and the duration. Arguments, texts and tokens are never logged.
