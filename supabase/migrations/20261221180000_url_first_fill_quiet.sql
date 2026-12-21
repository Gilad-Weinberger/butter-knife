-- Feed sync: an item that gets its first link (Moodle items now link to their calendar event,
-- WebWork sets to their Moodle launch) no longer gets a "Link changed" history entry.
-- Otherwise the same function as 20261215220321_functions.sql; create or replace keeps its grants.

create or replace function public.ingest_apply_assignments(p_feed_id uuid, p_items jsonb)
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
      -- A link filled in for the first time isn't a change worth showing; a changed or dropped one is.
      if v_existing.url is not null and v_existing.url is distinct from v_item ->> 'url' then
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
