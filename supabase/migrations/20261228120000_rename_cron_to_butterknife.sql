-- The app is now called Butterknife: the scheduled jobs and the Vault secrets they read get the
-- new name. Same schedules, same endpoints. Before this file the secrets did not exist, so the
-- jobs did nothing; to turn them on, create both (never in git):
--   select vault.create_secret('https://<production host>', 'butterknife_app_url');
--   select vault.create_secret('<the Vercel CRON_SECRET>',  'butterknife_cron_secret');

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
  select decrypted_secret into v_url    from vault.decrypted_secrets where name = 'butterknife_app_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'butterknife_cron_secret';
  if v_url is null or v_secret is null then
    raise notice 'call_app_cron: butterknife_app_url / butterknife_cron_secret missing from Vault';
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

-- Remove the old names. Only jobs that exist, so the file also works on a fresh database.
select cron.unschedule(jobname) from cron.job
where jobname in ('cfpp-ingest', 'cfpp-catalog', 'cfpp-cleanup', 'cfpp-cron-log-cleanup');

select cron.schedule('butterknife-ingest', '*/5 * * * *', $$select private.call_app_cron('/api/cron/ingest')$$);
select cron.schedule('butterknife-catalog', '30 0 * * *', $$select private.call_app_cron('/api/cron/maintenance?task=catalog')$$);
select cron.schedule('butterknife-cleanup', '45 0 * * *', $$select private.call_app_cron('/api/cron/maintenance?task=cleanup')$$);
select cron.schedule('butterknife-cron-log-cleanup', '15 1 * * *', $$delete from cron.job_run_details where end_time < now() - interval '7 days'$$);
