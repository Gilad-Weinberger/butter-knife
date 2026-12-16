-- S13 (ADR-0003): the database is the scheduler. pg_cron calls the app's cron endpoints
-- through pg_net. The app URL and the bearer secret live in Vault, never in git:
--   select vault.create_secret('https://<production host>', 'cfpp_app_url');
--   select vault.create_secret('<the Vercel CRON_SECRET>',  'cfpp_cron_secret');
-- Until both exist, each run is a no-op that raises a notice.

create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

-- POSTs to <app>/<path> with the cron bearer. Returns the pg_net request id (null if unconfigured).
create or replace function private.call_app_cron(p_path text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_url    text;
  v_secret text;
begin
  select decrypted_secret into v_url    from vault.decrypted_secrets where name = 'cfpp_app_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'cfpp_cron_secret';
  if v_url is null or v_secret is null then
    raise notice 'call_app_cron: cfpp_app_url / cfpp_cron_secret missing from Vault';
    return null;
  end if;
  return net.http_post(
    url := rtrim(v_url, '/') || p_path,
    headers := jsonb_build_object('Authorization', 'Bearer ' || v_secret, 'Content-Type', 'application/json'),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
end;
$fn$;
revoke all on function private.call_app_cron(text) from public, anon, authenticated;

-- Every 5 minutes: claim due feeds and poll them. Per-feed intervals live in the app
-- (Moodle 15/60 min with course dedup, CheeseFork 6 h; docs/ingestion.md).
select cron.schedule('cfpp-ingest', '*/5 * * * *', $$select private.call_app_cron('/api/cron/ingest')$$);

-- Daily at 00:30 UTC (02:30 / 03:30 in Israel): refresh the SAP course catalog.
select cron.schedule('cfpp-catalog', '30 0 * * *', $$select private.call_app_cron('/api/cron/maintenance?task=catalog')$$);

-- Daily at 00:45 UTC: maintenance_cleanup() (expired rate-limit windows, idempotency keys and the like).
select cron.schedule('cfpp-cleanup', '45 0 * * *', $$select private.call_app_cron('/api/cron/maintenance?task=cleanup')$$);

-- Keep pg_cron's own log small.
select cron.schedule('cfpp-cron-log-cleanup', '15 1 * * *', $$delete from cron.job_run_details where end_time < now() - interval '7 days'$$);
