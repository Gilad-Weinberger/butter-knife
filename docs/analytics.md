# Usage counts (PostHog)

Which features students use, and what breaks. The reasons are in [ADR-0006](adr/0006-usage-analytics.md). The code is `server/observability/analytics.ts`.

## Turn it on

Counting is off unless both variables are set:

| Variable | Value |
|---|---|
| `POSTHOG_KEY` | The project key (`phc_…`) from PostHog → Settings → Project |
| `ANALYTICS_ID_SECRET` | A random string of 32 characters or more. Never change it: every student would look new |

`APP_ENV` must be `production` on the live site. The charts show only events with `env = production`.

## Events

Student events also carry `via`: `app` or `claude`. Every event carries `env`.

| Event | Properties | When |
|---|---|---|
| `signed_up`, `signed_in` | `method` | Google or password sign-in |
| `page_viewed` | `page`, `step` | A page opens. `step` is for onboarding |
| `peek_opened` | `kind` | The details popup opens |
| `onboarding_step_skipped` | `step` | |
| `onboarding_completed` | | |
| `feed_connected` | `kind`, `first_sync` | |
| `feed_disconnected` | `kind` | |
| `extension_synced` | `kind` | The extension sends WeBWorK or Gradescope data |
| `assignment_scheduled` | `kind`, `hours` | Work is put on the calendar |
| `work_block_updated` | `change` | |
| `work_block_deleted` | | |
| `task_created` | `has_due`, `has_course` | |
| `status_changed` | `from`, `to` | |
| `progress_changed` | `bucket_from`, `bucket_to` | Progress moves to another bucket |
| `feature_requested`, `feature_voted`, `feature_commented` | | Never the text |
| `bug_reported` | | Never the text or the page |
| `moodle_submitted` | `files` | Moodle confirmed a submission made from our site. `files` is how many |
| `question_answered` | `skipped` | Never the answer |
| `claude_connected`, `claude_disconnected` | | |
| `claude_tool_used` | `tool`, `write`, `outcome`, `ms` | |

These are tied to nobody (id `server`):

| Event | Properties |
|---|---|
| `account_deleted` | |
| `feed_broken` | `kind`, `reason` |
| `feed_recovered` | `kind` |
| `api_failed` | `route` (ids removed), `method`, `status`, `code` |

## Add an event

1. Add it to `StudentEvents` or `SystemEvents`. Use fixed words and numbers only: `safeProps` silently drops the rest.
2. Call `track(session, …)` in the service, after the change succeeded.
3. Add it to the table above. If it is a new kind of data, update `content/legal/privacy.en.ts` and `privacy.he.ts`.

## Dashboards

The project is "Cheesefork++" in PostHog's US cloud. Test events are hidden by default.

| Dashboard | Answers |
|---|---|
| Cheesefork++ overview | Are students coming, and coming back? |
| Sign-up and activation | Where do new students stop? |
| Planning and progress | Do they plan and finish work? |
| Connections and reliability | Which connections and addresses fail? |
| Claude and feedback | Is Claude used, and what do students tell us? |

Leave autocapture, recordings, heatmaps and surveys off, and "Discard client IP data" on: the privacy policy depends on it.

## PostHog in Claude Code

`.mcp.json` lists the `posthog-cfpp` server. Run `/mcp` and sign in to use it. Whatever Claude reads there goes to Anthropic, so ask for totals and not for single students' events.
