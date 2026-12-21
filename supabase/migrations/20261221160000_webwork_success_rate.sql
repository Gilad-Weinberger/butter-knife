-- WebWork success rate: the student's score on a set (weighted average of its problems'
-- status %), read by the extension from the set's page next to the progress (the share of
-- problems attempted). Personal, like progress, so it lives on assignment_states.
alter table public.assignment_states
  add column success_rate smallint check (success_rate between 0 and 100);

-- Same signature; each p_progress element may now carry success_rate (0-100) as well.
-- Without it (extensions before 0.5.0) the stored success rate is left as it was.
create or replace function public.ingest_apply_webwork_progress(p_feed_id uuid, p_progress jsonb)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_user uuid;
  v_sem  text;
  v_upd  int := 0;
  v_ins  int := 0;
begin
  select f.user_id, f.semester into v_user, v_sem
  from public.feeds f
  where f.id = p_feed_id and f.kind::text = 'extension';
  if v_user is null then
    raise exception 'extension feed % not found', p_feed_id using errcode = 'P0002';
  end if;

  with targets as (
    select distinct on (a.id)
      a.id,
      t.p,
      t.sr,
      (case when t.p = 0 then 'not_started'
            when t.p = 100 then 'submitted'
            when t.p >= 90 then 'final_touches'
            else 'in_progress' end)::public.assignment_status as st
    from (
      select x.course_number, x.external_id,
             greatest(0, least(100, x.progress))::smallint as p,
             greatest(0, least(100, x.success_rate))::smallint as sr
      from jsonb_to_recordset(coalesce(p_progress, '[]'::jsonb)) as x(course_number text, external_id text, progress int, success_rate int)
      where x.course_number is not null and x.external_id is not null and x.progress is not null
    ) t
    join public.courses c on c.semester = v_sem and c.number = t.course_number
    join public.assignments a on a.course_id = c.id and a.external_id = t.external_id
    join public.enrollments e on e.course_id = a.course_id and e.user_id = v_user
    where a.semester = v_sem
      and a.source = 'webwork'
      and a.removed_at is null
    order by a.id
  ),
  upd as (
    update public.assignment_states s
    set progress = t.p, status = t.st, status_source = 'auto_extension',
        success_rate = coalesce(t.sr, s.success_rate),
        version = s.version + 1, updated_at = now(), updated_by = v_user
    from targets t
    where s.assignment_id = t.id
      and s.owner_user_id = v_user
      and s.archived_at is null
      and (s.progress <> t.p or s.status <> t.st or s.status_source <> 'auto_extension'
           or (t.sr is not null and s.success_rate is distinct from t.sr))
    returning s.id
  ),
  ins as (
    insert into public.assignment_states (assignment_id, owner_user_id, status, progress, success_rate, status_source, updated_by, version)
    select t.id, v_user, t.st, t.p, t.sr, 'auto_extension', v_user, 1
    from targets t
    where not exists (
      select 1 from public.assignment_states s
      where s.assignment_id = t.id and s.owner_user_id = v_user and s.archived_at is null
    )
    on conflict do nothing
    returning id
  )
  select (select count(*) from upd), (select count(*) from ins) into v_upd, v_ins;

  return jsonb_build_object('updated', v_upd, 'inserted', v_ins);
end;
$$;

revoke all on function public.ingest_apply_webwork_progress(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.ingest_apply_webwork_progress(uuid, jsonb) to service_role;
