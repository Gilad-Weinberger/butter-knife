# ADR-0003: How feed polling is triggered

Status: accepted (2026-12)

## Context

Moodle and CheeseFork calendars must be polled every 15–60 minutes per feed. Vercel cron runs at most once a day on the free plan, and we have no worker process.

## Decision

- Postgres `pg_cron` + `pg_net` call `POST /api/cron/ingest` every few minutes with `Authorization: Bearer $CRON_SECRET` (the secret is kept in Vault). Each call claims a batch of due feeds with `claim_due_feeds()` (`FOR UPDATE SKIP LOCKED` plus a 2-minute lease), so overlapping calls never poll the same feed.
- The schedule only exists once the app has a public URL (step S13). Locally, `npm run cron:local` calls the same endpoint every 30 seconds.
- `app_config.ingest_paused` is a kill switch for all outbound polling.

## Consequences

- No extra infrastructure; the database is the scheduler and the queue.
- Cron endpoints must be idempotent and fast; each run is recorded in `ingest_runs`.
