-- Synced status for WebWork and GR++ (docs/ingestion.md "Submitted tracking").
-- No table change: assignment_states.status_source already allows auto_extension and auto_grpp.
-- Both functions apply one sync to the feed owner's own states, only for assignments of
-- courses they are enrolled in, in the feed's semester. Personal status never goes to
-- assignment_versions: that history is shared course-wide.

-- WebWork: the extension reads each set's score from WebWork's Grades page. The progress is
-- WebWork's, not the student's: it always overwrites (WebWork sets have no manual status).
-- Status follows the progress the way the slider does: 0 not started, 1-89 in progress,
-- 90-99 final touches, 100 submitted.
create function public.ingest_apply_webwork_progress(p_feed_id uuid, p_progress jsonb)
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
      (case when t.p = 0 then 'not_started'
            when t.p = 100 then 'submitted'
            when t.p >= 90 then 'final_touches'
            else 'in_progress' end)::public.assignment_status as st
    from (
      select x.external_id, greatest(0, least(100, x.progress))::smallint as p
      from jsonb_to_recordset(coalesce(p_progress, '[]'::jsonb)) as x(external_id text, progress int)
      where x.external_id is not null and x.progress is not null
    ) t
    join public.assignments a on a.external_id = t.external_id
    join public.enrollments e on e.course_id = a.course_id and e.user_id = v_user
    where a.semester = v_sem
      and a.source = 'webwork'
      and a.removed_at is null
    order by a.id
  ),
  upd as (
    update public.assignment_states s
    set progress = t.p, status = t.st, status_source = 'auto_extension',
        version = s.version + 1, updated_at = now(), updated_by = v_user
    from targets t
    where s.assignment_id = t.id
      and s.owner_user_id = v_user
      and s.archived_at is null
      and (s.progress <> t.p or s.status <> t.st or s.status_source <> 'auto_extension')
    returning s.id
  ),
  ins as (
    insert into public.assignment_states (assignment_id, owner_user_id, status, progress, status_source, updated_by, version)
    select t.id, v_user, t.st, t.p, 'auto_extension', v_user, 1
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

-- GR++: a `.PHW` event in the calendar means the homework was submitted.
-- - submitted: set Submitted / 100 %, unless already Submitted or the student overrode us
-- - pending:   homework in this poll without a marker; undo only a Submitted this sync set
--   itself. Only ids present in the poll are passed, so an empty feed never un-submits.
create function public.ingest_apply_grpp_status(p_feed_id uuid, p_submitted text[], p_pending text[])
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_user uuid;
  v_sem  text;
  v_sub  int := 0;
  v_rev  int := 0;
begin
  select f.user_id, f.semester into v_user, v_sem
  from public.feeds f
  where f.id = p_feed_id and f.kind::text = 'grpp';
  if v_user is null then
    raise exception 'grpp feed % not found', p_feed_id using errcode = 'P0002';
  end if;

  with targets as (
    select a.id
    from public.assignments a
    join public.enrollments e on e.course_id = a.course_id and e.user_id = v_user
    where a.semester = v_sem
      and a.source = 'grpp'
      and a.removed_at is null
      and a.external_id = any(coalesce(p_submitted, '{}'))
  ),
  upd as (
    update public.assignment_states s
    set status = 'submitted', progress = 100, status_source = 'auto_grpp',
        version = s.version + 1, updated_at = now(), updated_by = v_user
    from targets t
    where s.assignment_id = t.id
      and s.owner_user_id = v_user
      and s.archived_at is null
      and s.status <> 'submitted'
      and s.status_source <> 'manual_over_auto'
    returning s.id
  ),
  ins as (
    insert into public.assignment_states (assignment_id, owner_user_id, status, progress, status_source, updated_by, version)
    select t.id, v_user, 'submitted', 100, 'auto_grpp', v_user, 1
    from targets t
    where not exists (
      select 1 from public.assignment_states s
      where s.assignment_id = t.id and s.owner_user_id = v_user and s.archived_at is null
    )
    on conflict do nothing
    returning id
  )
  select (select count(*) from upd) + (select count(*) from ins) into v_sub;

  with rev as (
    update public.assignment_states s
    set status = 'final_touches', progress = 90,
        version = s.version + 1, updated_at = now(), updated_by = v_user
    from public.assignments a
    where s.assignment_id = a.id
      and a.semester = v_sem
      and a.source = 'grpp'
      and a.external_id = any(coalesce(p_pending, '{}'))
      and s.owner_user_id = v_user
      and s.archived_at is null
      and s.status = 'submitted'
      and s.status_source = 'auto_grpp'
    returning s.id
  )
  select count(*) into v_rev from rev;

  return jsonb_build_object('submitted', v_sub, 'reverted', v_rev);
end;
$$;

revoke all on function public.ingest_apply_grpp_status(uuid, text[], text[]) from public, anon, authenticated;
grant execute on function public.ingest_apply_grpp_status(uuid, text[], text[]) to service_role;
