-- Cheesefork++ · functions and triggers (PRD §11.3, §10.4, corrections C5, C6)
--
-- Privilege rules used below:
--   * service-only functions: EXECUTE revoked from public/anon/authenticated,
--     granted to service_role. They are SECURITY INVOKER unless they must reach
--     Vault, in which case they are SECURITY DEFINER with search_path = ''.
--   * functions callable by signed-in users check auth.uid() themselves.

-- 1. New auth user -> profile ---------------------------------------------------
create function private.handle_new_user()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name, avatar_url)
  values (
    new.id,
    left(coalesce(
      nullif(new.raw_user_meta_data ->> 'full_name', ''),
      nullif(new.raw_user_meta_data ->> 'name', ''),
      nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
      'student'
    ), 120),
    new.raw_user_meta_data ->> 'avatar_url'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function private.handle_new_user();

-- 2. Vault ----------------------------------------------------------------------
-- Secrets are destroyed whenever the row pointing at them goes away, including
-- through ON DELETE CASCADE when an account is deleted.
create function private.delete_vault_secret()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if tg_table_name = 'feeds' then
    delete from vault.secrets where id = old.secret_id;
  elsif tg_table_name = 'google_integrations' then
    delete from vault.secrets where id = old.refresh_secret_id;
  end if;
  return old;
end;
$$;

create trigger feeds_delete_secret
after delete on public.feeds
for each row execute function private.delete_vault_secret();

create trigger google_integrations_delete_secret
after delete on public.google_integrations
for each row execute function private.delete_vault_secret();

create function public.create_feed(
  p_user_id uuid,
  p_kind public.feed_kind,
  p_semester text,
  p_secret text,
  p_display_mask text,
  p_host text
)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_secret_id uuid;
  v_feed_id   uuid;
begin
  v_secret_id := vault.create_secret(p_secret, null, 'cfpp feed secret');
  insert into public.feeds (user_id, kind, semester, secret_id, display_mask, host)
  values (p_user_id, p_kind, p_semester, v_secret_id, p_display_mask, p_host)
  returning id into v_feed_id;
  return v_feed_id;
end;
$$;

-- Reconnect: replace the secret in place and reset health.
create function public.replace_feed_secret(
  p_feed_id uuid,
  p_secret text,
  p_display_mask text,
  p_host text
)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_secret_id uuid;
begin
  select secret_id into v_secret_id from public.feeds where id = p_feed_id for update;
  if v_secret_id is null then
    raise exception 'feed % not found', p_feed_id using errcode = 'P0002';
  end if;
  perform vault.update_secret(v_secret_id, p_secret);
  update public.feeds
  set display_mask = p_display_mask,
      host = p_host,
      status = 'ok',
      consecutive_auth_failures = 0,
      consecutive_failures = 0,
      last_error_class = null,
      last_hash = null,
      etag = null,
      last_modified = null,
      next_poll_at = now(),
      lease_until = null
  where id = p_feed_id;
end;
$$;

create function public.read_feed_secret(p_feed_id uuid)
returns text
language sql stable security definer
set search_path = ''
as $$
  select ds.decrypted_secret
  from public.feeds f
  join vault.decrypted_secrets ds on ds.id = f.secret_id
  where f.id = p_feed_id
$$;

-- 3. Ingestion: claim and coverage ------------------------------------------------
create function public.claim_due_feeds(p_limit int default 40)
returns setof public.feeds
language sql
set search_path = ''
as $$
  update public.feeds f
  set lease_until = now() + interval '2 minutes'
  where f.id in (
    select id from public.feeds
    where next_poll_at <= now()
      and status in ('ok','degraded')
      and (lease_until is null or lease_until < now())
    order by next_poll_at
    limit least(greatest(p_limit, 1), 200)
    for update skip locked
  )
  returning f.*
$$;

-- C5 coverage: the fast interval this feed's courses need, and whether every one
-- of them was refreshed recently enough by some other healthy feed.
create function public.feed_coverage(p_feed_id uuid)
returns table (interval_minutes int, covered boolean)
language sql stable
set search_path = ''
as $$
  with feed as (
    select * from public.feeds where id = p_feed_id
  ),
  course_need as (
    select e.course_id,
           case when exists (
             select 1 from public.assignments a
             where a.course_id = e.course_id
               and a.removed_at is null
               and a.due_at between now() and now() + interval '72 hours'
           ) then 15 else 60 end as minutes
    from feed
    join public.enrollments e on e.user_id = feed.user_id
    join public.courses c on c.id = e.course_id and c.semester = feed.semester
  ),
  course_cover as (
    select cn.course_id, cn.minutes,
           exists (
             select 1
             from public.feeds f2
             join public.enrollments e2 on e2.user_id = f2.user_id and e2.course_id = cn.course_id
             cross join feed
             where f2.id <> feed.id
               and f2.kind = feed.kind
               and f2.semester = feed.semester
               and f2.status = 'ok'
               and f2.last_ok_at > now() - make_interval(mins => cn.minutes)
           ) as is_covered
    from course_need cn
  )
  select coalesce(min(minutes), 60)::int,
         coalesce(bool_and(is_covered), false)
  from course_cover
$$;

-- 4. Ingestion: canonical resolution (C5) ----------------------------------------
-- Rule: the course-wide date changes only when >= 2 healthy feeds report the
-- new value and no healthy feed polled since then still reports the old one.
-- A course observed by a single feed follows that feed. Any other difference is
-- that user's personal override (an extension). A first sighting of a different
-- value asks up to 2 other feeds to re-poll now, so real moves land within minutes.
create function private.recompute_canonical(p_assignment_id uuid, p_feed_id uuid, p_obs_changed boolean)
returns int
language plpgsql
set search_path = ''
as $$
declare
  v_old       timestamptz;
  v_since     timestamptz;
  v_new       timestamptz;
  v_total     int;
  v_cand      timestamptz;
  v_cand_cnt  int;
  v_cand_from timestamptz;
  v_changed   int := 0;
begin
  select due_at, coalesce(due_changed_at, first_seen_at)
    into v_old, v_since
  from public.assignments where id = p_assignment_id for update;

  select count(*) into v_total
  from public.feed_observations o
  join public.feeds f on f.id = o.feed_id
  where o.assignment_id = p_assignment_id and o.missed_polls = 0 and f.status in ('ok','degraded');

  if v_total = 0 then
    return 0;
  end if;

  if v_total = 1 then
    select o.due_at into v_new
    from public.feed_observations o
    join public.feeds f on f.id = o.feed_id
    where o.assignment_id = p_assignment_id and o.missed_polls = 0 and f.status in ('ok','degraded');
  else
    select o.due_at, count(*), min(o.seen_at)
      into v_cand, v_cand_cnt, v_cand_from
    from public.feed_observations o
    join public.feeds f on f.id = o.feed_id
    where o.assignment_id = p_assignment_id
      and o.missed_polls = 0
      and f.status in ('ok','degraded')
      and o.due_at is distinct from v_old
    group by o.due_at
    order by count(*) desc, o.due_at asc
    limit 1;

    v_new := v_old;
    if v_cand is not null and v_cand_cnt >= 2 and not exists (
      select 1
      from public.feed_observations o
      join public.feeds f on f.id = o.feed_id
      where o.assignment_id = p_assignment_id
        and o.missed_polls = 0
        and f.status in ('ok','degraded')
        and o.due_at = v_old
        and o.seen_at > v_cand_from
    ) then
      v_new := v_cand;
    elsif v_cand is not null and p_obs_changed then
      update public.feeds
      set next_poll_at = now()
      where id in (
        select o.feed_id
        from public.feed_observations o
        join public.feeds f on f.id = o.feed_id
        where o.assignment_id = p_assignment_id
          and o.feed_id <> p_feed_id
          and f.status = 'ok'
          and f.next_poll_at > now() + interval '5 minutes'
        order by o.seen_at asc
        limit 2
      );
    end if;
  end if;

  if v_new is distinct from v_old then
    update public.assignments
    set due_at = v_new, due_changed_at = now(), updated_at = now()
    where id = p_assignment_id;
    v_since := now();

    insert into public.assignment_versions (assignment_id, field, old_value, new_value, source_feed_id)
    values (p_assignment_id, 'due_at', v_old::text, v_new::text, p_feed_id);

    insert into public.notifications (user_id, kind, payload)
    select e.user_id, 'deadline_moved',
           jsonb_build_object('assignmentId', p_assignment_id, 'from', v_old, 'to', v_new)
    from public.assignments a
    join public.enrollments e on e.course_id = a.course_id
    where a.id = p_assignment_id;

    v_changed := 1;
  end if;

  -- Personal overrides, from observations made since the last course-wide change.
  insert into public.user_assignment_overrides (user_id, assignment_id, due_at, origin)
  select distinct on (f.user_id) f.user_id, p_assignment_id, o.due_at, 'feed'
  from public.feed_observations o
  join public.feeds f on f.id = o.feed_id
  where o.assignment_id = p_assignment_id
    and o.missed_polls = 0
    and o.due_at <> v_new
    and o.seen_at >= v_since - interval '1 second'
  order by f.user_id, o.seen_at desc
  on conflict (user_id, assignment_id) do update
    set due_at = excluded.due_at
    where public.user_assignment_overrides.origin = 'feed';

  delete from public.user_assignment_overrides u
  using public.feed_observations o, public.feeds f
  where u.assignment_id = p_assignment_id
    and u.origin = 'feed'
    and o.assignment_id = p_assignment_id
    and o.feed_id = f.id
    and f.user_id = u.user_id
    and o.missed_polls = 0
    and o.due_at = v_new;

  return v_changed;
end;
$$;

-- 5. Ingestion: apply one feed's assignments in one transaction -------------------
-- p_items: [{course_number, course_name, source, external_id, title,
--            description_html, description_hash, url, opens_at, due_at}]
create function public.ingest_apply_assignments(p_feed_id uuid, p_items jsonb)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_feed        public.feeds%rowtype;
  v_item        jsonb;
  v_course_id   uuid;
  v_existing    public.assignments%rowtype;
  v_aid         uuid;
  v_prev_due    timestamptz;
  v_seen        uuid[] := '{}';
  v_new_count   int := 0;
  v_moved       int := 0;
  v_updated     int := 0;
  v_removed     int := 0;
  v_stubs       int := 0;
  v_missing     uuid;
  v_due         timestamptz;
  v_opens       timestamptz;
  v_source      public.assignment_source;
begin
  select * into v_feed from public.feeds where id = p_feed_id;
  if not found then
    raise exception 'feed % not found', p_feed_id using errcode = 'P0002';
  end if;
  if v_feed.semester is null then
    raise exception 'feed % has no semester', p_feed_id;
  end if;

  for v_item in select * from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    v_due    := (v_item ->> 'due_at')::timestamptz;
    v_opens  := (v_item ->> 'opens_at')::timestamptz;
    v_source := (v_item ->> 'source')::public.assignment_source;

    -- Course (C8: a stub when the catalog doesn't know the number yet)
    select id into v_course_id
    from public.courses
    where semester = v_feed.semester and number = v_item ->> 'course_number';
    if v_course_id is null then
      insert into public.courses (semester, number, name_he, origin)
      values (v_feed.semester, v_item ->> 'course_number',
              coalesce(nullif(v_item ->> 'course_name', ''), v_item ->> 'course_number'), 'feed')
      on conflict (semester, number) do update set origin = public.courses.origin
      returning id into v_course_id;
      v_stubs := v_stubs + 1;
    end if;

    -- Assignment
    v_aid := null;
    insert into public.assignments
      (semester, course_id, source, external_id, title, description_html, description_hash, url, opens_at, due_at)
    values
      (v_feed.semester, v_course_id, v_source, v_item ->> 'external_id', v_item ->> 'title',
       v_item ->> 'description_html', v_item ->> 'description_hash', v_item ->> 'url', v_opens, v_due)
    on conflict (semester, course_id, source, external_id) do nothing
    returning id into v_aid;

    if v_aid is not null then
      v_new_count := v_new_count + 1;
    else
      select * into v_existing
      from public.assignments
      where semester = v_feed.semester and course_id = v_course_id
        and source = v_source and external_id = v_item ->> 'external_id';
      v_aid := v_existing.id;

      if v_existing.title is distinct from v_item ->> 'title' then
        insert into public.assignment_versions (assignment_id, field, old_value, new_value, source_feed_id)
        values (v_aid, 'title', v_existing.title, v_item ->> 'title', p_feed_id);
      end if;
      if v_existing.url is distinct from v_item ->> 'url' then
        insert into public.assignment_versions (assignment_id, field, old_value, new_value, source_feed_id)
        values (v_aid, 'url', v_existing.url, v_item ->> 'url', p_feed_id);
      end if;
      if v_existing.description_hash is distinct from v_item ->> 'description_hash' then
        insert into public.assignment_versions (assignment_id, field, old_value, new_value, source_feed_id)
        values (v_aid, 'description', v_existing.description_hash, v_item ->> 'description_hash', p_feed_id);
      end if;
      if v_existing.opens_at is distinct from v_opens then
        insert into public.assignment_versions (assignment_id, field, old_value, new_value, source_feed_id)
        values (v_aid, 'opens_at', v_existing.opens_at::text, v_opens::text, p_feed_id);
      end if;
      if v_existing.removed_at is not null then
        insert into public.assignment_versions (assignment_id, field, old_value, new_value, source_feed_id)
        values (v_aid, 'removed', 'true', 'false', p_feed_id);
      end if;

      if v_existing.title is distinct from v_item ->> 'title'
         or v_existing.url is distinct from v_item ->> 'url'
         or v_existing.description_hash is distinct from v_item ->> 'description_hash'
         or v_existing.opens_at is distinct from v_opens
         or v_existing.removed_at is not null then
        update public.assignments
        set title = v_item ->> 'title',
            url = v_item ->> 'url',
            description_html = v_item ->> 'description_html',
            description_hash = v_item ->> 'description_hash',
            opens_at = v_opens,
            removed_at = null,
            updated_at = now()
        where id = v_aid;
        v_updated := v_updated + 1;
      end if;
    end if;

    -- Observation
    select due_at into v_prev_due
    from public.feed_observations
    where feed_id = p_feed_id and assignment_id = v_aid;

    insert into public.feed_observations (feed_id, assignment_id, due_at, opens_at, seen_at, missed_polls)
    values (p_feed_id, v_aid, v_due, v_opens, now(), 0)
    on conflict (feed_id, assignment_id) do update
      set due_at = excluded.due_at, opens_at = excluded.opens_at, seen_at = now(), missed_polls = 0;

    v_seen := v_seen || v_aid;
    v_moved := v_moved + private.recompute_canonical(v_aid, p_feed_id, v_prev_due is distinct from v_due);
  end loop;

  -- Items this feed no longer lists. Removal needs every healthy feed to have
  -- missed it twice, and only inside the export window, because Moodle drops
  -- past items from "recent and upcoming" on its own.
  for v_missing in
    update public.feed_observations
    set missed_polls = least(missed_polls + 1, 100)
    where feed_id = p_feed_id and not (assignment_id = any (v_seen))
    returning assignment_id
  loop
    if not exists (
      select 1
      from public.feed_observations o
      join public.feeds f on f.id = o.feed_id
      where o.assignment_id = v_missing
        and f.status in ('ok','degraded')
        and o.missed_polls < 2
    ) then
      update public.assignments
      set removed_at = now(), updated_at = now()
      where id = v_missing
        and removed_at is null
        and source <> 'manual'
        and due_at between now() + interval '1 day' and now() + interval '50 days';
      if found then
        insert into public.assignment_versions (assignment_id, field, old_value, new_value, source_feed_id)
        values (v_missing, 'removed', 'false', 'true', p_feed_id);
        v_removed := v_removed + 1;
      end if;
    end if;
  end loop;

  return jsonb_build_object(
    'new', v_new_count, 'updated', v_updated, 'moved', v_moved,
    'removed', v_removed, 'stubCourses', v_stubs, 'seen', coalesce(array_length(v_seen, 1), 0)
  );
end;
$$;

-- p_events: [{uid, kind, title, location, starts_at, ends_at, all_day,
--             course_number?, course_name?, meta?}]
create function public.ingest_replace_calendar_events(p_feed_id uuid, p_events jsonb)
returns int
language plpgsql
set search_path = ''
as $$
declare
  v_feed  public.feeds%rowtype;
  v_count int;
begin
  select * into v_feed from public.feeds where id = p_feed_id;
  if not found then
    raise exception 'feed % not found', p_feed_id using errcode = 'P0002';
  end if;

  delete from public.calendar_events where feed_id = p_feed_id;

  insert into public.calendar_events
    (user_id, feed_id, course_id, kind, uid, title, location, starts_at, ends_at, all_day, meta)
  select v_feed.user_id, p_feed_id,
         (select c.id from public.courses c
          where c.semester = v_feed.semester
            and (c.number = e ->> 'course_number'
                 or (nullif(e ->> 'course_number', '') is null and c.name_he = e ->> 'course_name'))
          order by c.origin = 'catalog' desc
          limit 1),
         e ->> 'kind', e ->> 'uid', e ->> 'title', e ->> 'location',
         (e ->> 'starts_at')::timestamptz, (e ->> 'ends_at')::timestamptz,
         coalesce((e ->> 'all_day')::boolean, false), coalesce(e -> 'meta', '{}'::jsonb)
  from jsonb_array_elements(coalesce(p_events, '[]'::jsonb)) e
  on conflict (feed_id, uid, starts_at) do nothing;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- 6. Classmate pulse with k-anonymity (PRD §8.4) ------------------------------------
create function public.assignment_pulse(p_assignment_id uuid)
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
    where s.assignment_id = p_assignment_id and s.archived_at is null and s.owner_user_id is not null
    union all
    select s.status
    from public.assignment_states s
    join public.partner_members m on m.group_id = s.owner_group_id
    where s.assignment_id = p_assignment_id and s.archived_at is null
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

-- 7. Community read model (M2): anonymous authors are stripped in SQL ------------
-- Replaces the PRD's insights_public view: a security_invoker view would hide
-- others' posts behind insights RLS, and a definer view bypasses RLS entirely.
create function public.get_assignment_insights(p_assignment_id uuid, p_limit int default 20, p_before timestamptz default null)
returns table (
  id uuid, tag public.insight_tag, body text, is_anonymous boolean, anon_seed text,
  author_id uuid, author_name text, author_avatar text, created_at timestamptz,
  created_day date, up int, down int, mine boolean, needs_review boolean
)
language sql stable security definer
set search_path = ''
as $$
  select i.id, i.tag, i.body, i.is_anonymous,
         case when i.is_anonymous then i.anon_seed end,
         case when i.is_anonymous then null else i.author_id end,
         case when i.is_anonymous then null else p.display_name end,
         case when i.is_anonymous then null else p.avatar_url end,
         case when i.is_anonymous then null else i.created_at end,
         (i.created_at at time zone 'Asia/Jerusalem')::date,
         i.up, i.down,
         i.author_id = (select auth.uid()),
         i.needs_review
  from public.insights i
  join public.profiles p on p.id = i.author_id
  where i.assignment_id = p_assignment_id
    and i.deleted_at is null
    and i.hidden_at is null
    and private.can_see_assignment(p_assignment_id)
    and (p_before is null or i.created_at < p_before)
  order by i.created_at desc
  limit least(greatest(p_limit, 1), 100)
$$;

-- 8. Rate limiting (fixed window, atomic upsert) ---------------------------------
create function public.rate_limit_hit(p_key text, p_window_seconds int, p_max int)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_count int;
  v_start timestamptz;
  v_window interval := make_interval(secs => p_window_seconds);
begin
  insert into public.rate_limits as r (key, window_start, count)
  values (p_key, now(), 1)
  on conflict (key) do update
    set window_start = case when r.window_start <= now() - v_window then now() else r.window_start end,
        count        = case when r.window_start <= now() - v_window then 1 else r.count + 1 end
  returning count, window_start into v_count, v_start;

  return jsonb_build_object(
    'allowed', v_count <= p_max,
    'remaining', greatest(p_max - v_count, 0),
    'retryAfter', greatest(0, ceil(extract(epoch from (v_start + v_window - now())))::int)
  );
end;
$$;

-- 9. Maintenance -------------------------------------------------------------------
create function public.maintenance_cleanup()
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_idem int; v_rl int; v_notif int; v_runs int; v_invites int; v_otps int;
begin
  delete from public.idempotency_keys where created_at < now() - interval '24 hours';
  get diagnostics v_idem = row_count;
  delete from public.rate_limits where window_start < now() - interval '1 day';
  get diagnostics v_rl = row_count;
  delete from public.notifications where created_at < now() - interval '90 days';
  get diagnostics v_notif = row_count;
  delete from public.ingest_runs where started_at < now() - interval '30 days';
  get diagnostics v_runs = row_count;
  delete from public.partner_invites where expires_at < now() - interval '7 days';
  get diagnostics v_invites = row_count;
  delete from public.technion_otps where expires_at < now();
  get diagnostics v_otps = row_count;
  delete from public.audit_log where created_at < now() - interval '2 years';
  return jsonb_build_object('idempotencyKeys', v_idem, 'rateLimits', v_rl, 'notifications', v_notif,
                            'ingestRuns', v_runs, 'invites', v_invites, 'otps', v_otps);
end;
$$;

-- 10. Privileges ---------------------------------------------------------------------
revoke all on function
  public.create_feed(uuid, public.feed_kind, text, text, text, text),
  public.replace_feed_secret(uuid, text, text, text),
  public.read_feed_secret(uuid),
  public.claim_due_feeds(int),
  public.feed_coverage(uuid),
  public.ingest_apply_assignments(uuid, jsonb),
  public.ingest_replace_calendar_events(uuid, jsonb),
  public.assignment_pulse(uuid),
  public.get_assignment_insights(uuid, int, timestamptz),
  public.rate_limit_hit(text, int, int),
  public.maintenance_cleanup()
from public, anon, authenticated;

grant execute on function
  public.create_feed(uuid, public.feed_kind, text, text, text, text),
  public.replace_feed_secret(uuid, text, text, text),
  public.read_feed_secret(uuid),
  public.claim_due_feeds(int),
  public.feed_coverage(uuid),
  public.ingest_apply_assignments(uuid, jsonb),
  public.ingest_replace_calendar_events(uuid, jsonb),
  public.rate_limit_hit(text, int, int),
  public.maintenance_cleanup()
to service_role;

grant execute on function
  public.assignment_pulse(uuid),
  public.get_assignment_insights(uuid, int, timestamptz)
to authenticated, service_role;

revoke all on function private.handle_new_user(), private.delete_vault_secret() from public, anon, authenticated;
revoke all on function private.recompute_canonical(uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function private.recompute_canonical(uuid, uuid, boolean) to service_role;
