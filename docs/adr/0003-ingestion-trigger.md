# ADR-0003: How feed polling is triggered

Status: accepted (2026-12)

## Context

Moodle and CheeseFork calendars must be polled every 15–60 minutes per feed. Vercel cron runs at most once a day on the free plan, and we have no worker process.

## Decision

- Postgres `pg_cron` + `pg_net` call `POST /api/cron/ingest` every few minutes with `Authorization: Bearer $CRON_SECRET` (the secret is kept in Vault). Each call claims a batch of due feeds with `claim_due_feeds()` (`FOR UPDATE SKIP LOCKED` plus a 2-minute lease), so overlapping calls never poll the same feed.
- The schedule only exists once the app has a public URL (step S13). Locally, `npm run cron:local` calls the same endpoint every 30 seconds.
- `app_config.ingest_paused` is a kill switch for all outbound polling.
- Jobs (migrations `*_cron_jobs.sql` and `*_rename_cron_to_butterknife.sql`): `butterknife-ingest` every 5 min, `butterknife-catalog` daily 00:30 UTC, `butterknife-cleanup` daily 00:45 UTC, plus a daily trim of `cron.job_run_details` (keeps 7 days). They call `private.call_app_cron(path)`, which reads `butterknife_app_url` and `butterknife_cron_secret` from Vault, so neither is in git. Rotating the secret means updating Vercel's `CRON_SECRET` and the Vault secret together.
- **Refresh on open:** `GET /api/v1/assignments` schedules, with `after()`, a poll of the caller's feeds that are already due (`refreshDueFeedsForUser`, a conditional lease update per feed). An open app is fresh within one focus refetch even between ticks; the tick still serves everyone who isn't looking (moved deadlines need several feeds polling, and M2 notifications need background polls).

## Why a 5-minute tick (checked 2026-12)

Without a scheduler, a feed is fetched only when it is added and on "Sync now". The tick only claims feeds whose own `next_poll_at` has passed, so the per-feed cadence decides the load on Moodle, not the tick:

| Feed | Interval | Why |
|---|---|---|
| Moodle, a course deadline within 72 h | 15 min | last-minute extensions and moved deadlines |
| Moodle, otherwise | 60 min | new homework appears a few times a week |
| Moodle, every course covered by another healthy feed | 6 h | course-level dedup (C5) |
| CheeseFork | 6 h | timetables change rarely; room changes still land the same day |

About 8,600 tick invocations a month, each a few cheap queries when nothing is due.

## Consequences

- No extra infrastructure; the database is the scheduler and the queue.
- Cron endpoints must be idempotent and fast; each run is recorded in `ingest_runs`.
