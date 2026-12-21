-- Ignored items are the student's call: the Moodle, GR++ and WebWork syncs leave them alone,
-- and the community pulse doesn't count them. Same bodies as before plus the
-- `s.status <> 'ignored'` guards; same signatures, so the grants are kept.

create or replace function public.ingest_apply_moodle_status(p_feed_id uuid, p_submitted text[], p_pending text[])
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
  where f.id = p_feed_id and f.kind::text = 'moodle_ws';
  if v_user is null then
    raise exception 'status feed % not found', p_feed_id using errcode = 'P0002';
  end if;

  with targets as (
    select a.id
    from public.assignments a
    join public.enrollments e on e.course_id = a.course_id and e.user_id = v_user
    where a.semester = v_sem
      and a.source = 'moodle'
      and a.removed_at is null
      and a.external_id = any(coalesce(p_submitted, '{}'))
  ),
  upd as (
    update public.assignment_states s
    set status = 'submitted', progress = 100, status_source = 'auto_moodle',
        version = s.version + 1, updated_at = now(), updated_by = v_user
    from targets t
    where s.assignment_id = t.id
      and s.owner_user_id = v_user
      and s.archived_at is null
      and s.status <> 'submitted'
      and s.status_source <> 'manual_over_auto'
      and s.status <> 'ignored'
    returning s.id
  ),
  ins as (
    insert into public.assignment_states (assignment_id, owner_user_id, status, progress, status_source, updated_by, version)
    select t.id, v_user, 'submitted', 100, 'auto_moodle', v_user, 1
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
      and a.source = 'moodle'
      and a.external_id = any(coalesce(p_pending, '{}'))
      and s.owner_user_id = v_user
      and s.archived_at is null
      and s.status = 'submitted'
      and s.status_source = 'auto_moodle'
    returning s.id
  )
  select count(*) into v_rev from rev;

  return jsonb_build_object('submitted', v_sub, 'reverted', v_rev);
end;
$$;

create or replace function public.ingest_apply_grpp_status(p_feed_id uuid, p_submitted text[], p_pending text[])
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
      and s.status <> 'ignored'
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
      and s.status <> 'ignored'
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

create or replace function public.assignment_pulse(p_assignment_id uuid)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  k constant int := 5;
  v_users int; v_started int; v_submitted int; v_stuck int; v_enrolled int;
  v_raters int; v_diff numeric; v_hist int[]; v_med numeric; v_p25 numeric; v_p75 numeric;
  v_tips int;
begin
  -- Signed-in callers must be enrolled. The service role (auth.uid() is null) may read.
  if (select auth.uid()) is not null and not private.can_see_assignment(p_assignment_id) then
    return null;
  end if;

  with members as (
    select s.status
    from public.assignment_states s
    where s.assignment_id = p_assignment_id and s.archived_at is null and s.owner_user_id is not null and s.status <> 'ignored'
    union all
    select s.status
    from public.assignment_states s
    join public.partner_members m on m.group_id = s.owner_group_id
    where s.assignment_id = p_assignment_id and s.archived_at is null and s.status <> 'ignored'
  )
  select count(*),
         count(*) filter (where status <> 'not_started'),
         count(*) filter (where status = 'submitted'),
         count(*) filter (where status = 'stuck')
    into v_users, v_started, v_submitted, v_stuck
  from members;

  select count(*) into v_enrolled
  from public.enrollments e
  join public.assignments a on a.course_id = e.course_id
  where a.id = p_assignment_id;

  select count(*),
         avg(difficulty),
         array[
           count(*) filter (where difficulty = 1), count(*) filter (where difficulty = 2),
           count(*) filter (where difficulty = 3), count(*) filter (where difficulty = 4),
           count(*) filter (where difficulty = 5)
         ]::int[],
         percentile_cont(0.5) within group (order by hours),
         percentile_cont(0.25) within group (order by hours),
         percentile_cont(0.75) within group (order by hours)
    into v_raters, v_diff, v_hist, v_med, v_p25, v_p75
  from public.ratings
  where assignment_id = p_assignment_id;

  select count(*) into v_tips
  from public.insights
  where assignment_id = p_assignment_id and deleted_at is null and hidden_at is null;

  return jsonb_build_object(
    'k', k,
    'enrolled', v_enrolled,
    'usersWithState', v_users,
    'started',   case when v_users >= k then v_started end,
    'submitted', case when v_users >= k then v_submitted end,
    'stuck',     case when v_stuck >= k then v_stuck end,
    'stuckFew',  v_stuck > 0 and v_stuck < k,
    'raters', v_raters,
    'difficultyMean', case when v_raters >= k then round(v_diff, 2) end,
    'difficultyHist', case when v_raters >= k then to_jsonb(v_hist) end,
    'hoursMedian', case when v_raters >= k then round(v_med::numeric, 1) end,
    'hoursP25',    case when v_raters >= k then round(v_p25::numeric, 1) end,
    'hoursP75',    case when v_raters >= k then round(v_p75::numeric, 1) end,
    'tips', v_tips
  );
end;
$$;
