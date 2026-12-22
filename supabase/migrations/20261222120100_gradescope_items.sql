-- Which Gradescope assignments each student's own account reported, whether they submitted
-- them, and the Moodle assignment they are a part of (one Moodle homework is often several
-- Gradescope assignments, one per question).
--
-- public.assignments is shared by everyone in a course, but the match between a Gradescope
-- course and a Technion course can be a student's own choice. So a Gradescope assignment is
-- shown only to students who have a row here, and merges are personal too.
create table public.gradescope_items (
  user_id       uuid not null references public.profiles (id) on delete cascade,
  assignment_id uuid not null references public.assignments (id) on delete cascade,
  -- Disconnecting deletes the feed, and these rows with it.
  feed_id       uuid not null references public.feeds (id) on delete cascade,
  -- The Moodle assignment this is a part of; null: a card of its own.
  base_id       uuid references public.assignments (id) on delete set null,
  -- manual: the student attached or separated it; the matching leaves it alone.
  origin        text not null default 'auto' check (origin in ('auto', 'manual')),
  submitted     boolean not null default false,
  seen_at       timestamptz not null default now(),
  primary key (user_id, assignment_id),
  check (base_id is null or base_id <> assignment_id)
);
create index gradescope_items_assignment_idx on public.gradescope_items (assignment_id);
create index gradescope_items_feed_idx on public.gradescope_items (feed_id);
create index gradescope_items_base_idx on public.gradescope_items (base_id);

alter table public.gradescope_items enable row level security;
-- Read your own; only the server (service role) writes.
revoke all on public.gradescope_items from anon, authenticated;
grant select on public.gradescope_items to authenticated;
create policy gradescope_items_select_own on public.gradescope_items for select to authenticated
  using (user_id = (select auth.uid()));
grant select, insert, update, delete on public.gradescope_items to service_role;

-- Applies one sync's submitted counts to the feed owner's own states. Each item is
-- {assignment_id, submitted, total}: a Gradescope assignment (total 1) or the Moodle
-- assignment its parts belong to.
-- - all submitted: Submitted / 100 %, unless the student overrode a sync
-- - some:          In progress with their share, only over an untouched state or one this sync set
-- - none:          undo only what this sync set itself
-- Never lowers a status set by the student or by Moodle; never touches Ignored.
create function public.ingest_apply_gradescope_status(p_feed_id uuid, p_items jsonb)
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
  where f.id = p_feed_id and f.kind::text = 'gradescope';
  if v_user is null then
    raise exception 'gradescope feed % not found', p_feed_id using errcode = 'P0002';
  end if;

  with targets as (
    select distinct on (a.id)
      a.id,
      floor(100.0 * least(x.submitted, x.total) / x.total)::smallint as p
    from jsonb_to_recordset(coalesce(p_items, '[]'::jsonb)) as x(assignment_id uuid, submitted int, total int)
    join public.assignments a on a.id = x.assignment_id
    join public.enrollments e on e.course_id = a.course_id and e.user_id = v_user
    where a.semester = v_sem
      and a.source::text in ('gradescope', 'moodle')
      and x.total > 0
      and x.submitted >= 0
    order by a.id
  ),
  wanted as (
    select t.id, t.p,
      (case when t.p = 100 then 'submitted'
            when t.p = 0 then 'not_started'
            else 'in_progress' end)::public.assignment_status as st
    from targets t
  ),
  upd as (
    update public.assignment_states s
    set status = w.st, progress = w.p, status_source = 'auto_extension',
        version = s.version + 1, updated_at = now(), updated_by = v_user
    from wanted w
    where s.assignment_id = w.id
      and s.owner_user_id = v_user
      and s.archived_at is null
      and s.status <> 'ignored'
      and s.status_source <> 'manual_over_auto'
      and (s.status <> w.st or s.progress <> w.p)
      and (
        (w.p = 100 and s.status <> 'submitted')
        or (w.p between 1 and 99 and (s.status_source = 'auto_extension' or s.status = 'not_started'))
        or (w.p = 0 and s.status_source = 'auto_extension')
      )
    returning s.id
  ),
  ins as (
    insert into public.assignment_states (assignment_id, owner_user_id, status, progress, status_source, updated_by, version)
    select w.id, v_user, w.st, w.p, 'auto_extension', v_user, 1
    from wanted w
    where w.p > 0
      and not exists (
        select 1 from public.assignment_states s
        where s.assignment_id = w.id and s.owner_user_id = v_user and s.archived_at is null
      )
    on conflict do nothing
    returning id
  )
  select (select count(*) from upd), (select count(*) from ins) into v_upd, v_ins;

  return jsonb_build_object('updated', v_upd, 'inserted', v_ins);
end;
$$;

revoke all on function public.ingest_apply_gradescope_status(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.ingest_apply_gradescope_status(uuid, jsonb) to service_role;
