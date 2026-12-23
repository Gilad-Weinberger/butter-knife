-- Limits for connected apps (Claude, through /api/mcp). See docs/adr/0005-mcp-server.md.
--
-- An app's access token is a normal user token plus a `client_id` claim, so without this
-- file it could do everything the student can. Everything here applies only to tokens that
-- carry that claim: the website's own tokens behave exactly as before.
--
-- 1. Restrictive policies: they are ANDed with the existing ones, so they can only remove access.
-- 2. A cap on rows changed per student, for a token used directly on the Data API.
-- 3. A disconnected app loses access at once, not when its token expires.

-- 1. Helpers --------------------------------------------------------------------
create function private.is_app_token()
returns boolean
language sql stable
set search_path = ''
as $$
  select ((select auth.jwt()) ->> 'client_id') is not null
$$;

-- true for the website; for an app, only while its session exists. Disconnecting deletes it.
create function private.app_token_alive()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select case
    when ((select auth.jwt()) ->> 'client_id') is null then true
    else exists (
      select 1 from auth.sessions s
      where s.id = ((select auth.jwt()) ->> 'session_id')::uuid
        and s.user_id = (select auth.uid())
        and (s.not_after is null or s.not_after > now())
    )
  end
$$;

revoke all on function private.is_app_token(), private.app_token_alive() from public, anon;
grant execute on function private.is_app_token(), private.app_token_alive() to authenticated, service_role;

-- The same check for our server, once per request.
create function public.app_session_active()
returns boolean
language sql stable
set search_path = ''
as $$
  select private.app_token_alive()
$$;
revoke all on function public.app_session_active() from public, anon;
grant execute on function public.app_session_active() to authenticated;

-- 2. Tables an app may read, add to and edit ---------------------------------------
create policy app_select on public.custom_tasks as restrictive for select to authenticated
  using ((select private.app_token_alive()));
create policy app_insert on public.custom_tasks as restrictive for insert to authenticated
  with check ((select private.app_token_alive()) and (deleted_at is null or not (select private.is_app_token())));
create policy app_update on public.custom_tasks as restrictive for update to authenticated
  using ((select private.app_token_alive()))
  with check ((select private.app_token_alive()) and (deleted_at is null or not (select private.is_app_token())));
create policy app_delete on public.custom_tasks as restrictive for delete to authenticated
  using (not (select private.is_app_token()));

create policy app_select on public.assignment_states as restrictive for select to authenticated
  using ((select private.app_token_alive()));
create policy app_insert on public.assignment_states as restrictive for insert to authenticated
  with check ((select private.app_token_alive()) and (archived_at is null or not (select private.is_app_token())));
create policy app_update on public.assignment_states as restrictive for update to authenticated
  using ((select private.app_token_alive()))
  with check ((select private.app_token_alive()) and (archived_at is null or not (select private.is_app_token())));
create policy app_delete on public.assignment_states as restrictive for delete to authenticated
  using (not (select private.is_app_token()));

do $$
declare t text;
begin
  foreach t in array array['work_blocks', 'personal_estimates'] loop
    execute format('create policy app_select on public.%I as restrictive for select to authenticated using ((select private.app_token_alive()))', t);
    execute format('create policy app_insert on public.%I as restrictive for insert to authenticated with check ((select private.app_token_alive()))', t);
    execute format('create policy app_update on public.%I as restrictive for update to authenticated using ((select private.app_token_alive())) with check ((select private.app_token_alive()))', t);
    execute format('create policy app_delete on public.%I as restrictive for delete to authenticated using (not (select private.is_app_token()))', t);
  end loop;

  -- 3. Tables an app may only read -------------------------------------------------
  foreach t in array array[
    'profiles', 'enrollments', 'user_assignment_overrides', 'feeds', 'calendar_events', 'gradescope_items',
    'courses', 'semesters', 'assignments', 'assignment_versions'
  ] loop
    execute format('create policy app_select on public.%I as restrictive for select to authenticated using ((select private.app_token_alive()))', t);
    execute format('create policy app_insert on public.%I as restrictive for insert to authenticated with check (not (select private.is_app_token()))', t);
    execute format('create policy app_update on public.%I as restrictive for update to authenticated using (not (select private.is_app_token()))', t);
    execute format('create policy app_delete on public.%I as restrictive for delete to authenticated using (not (select private.is_app_token()))', t);
  end loop;

  -- 4. Tables an app may not touch ---------------------------------------------------
  foreach t in array array[
    'ratings', 'insights', 'insight_votes', 'reports', 'notifications', 'push_subscriptions',
    'partner_groups', 'partner_members', 'partner_invites', 'google_integrations', 'ics_out_tokens'
  ] loop
    execute format('create policy app_none on public.%I as restrictive for all to authenticated using (not (select private.is_app_token())) with check (not (select private.is_app_token()))', t);
  end loop;
end $$;

-- 5. Functions that bypass RLS --------------------------------------------------------
-- assignment_pulse and get_assignment_insights check this one, so a disconnected app gets nothing.
create or replace function private.can_see_assignment(p_assignment_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select private.app_token_alive() and exists (
    select 1
    from public.assignments a
    join public.enrollments e on e.course_id = a.course_id
    where a.id = p_assignment_id and e.user_id = (select auth.uid())
  )
$$;

-- Unchanged except for the is_app_token() line: community tips are not for apps.
create or replace function public.get_assignment_insights(p_assignment_id uuid, p_limit int default 20, p_before timestamptz default null)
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
    and not private.is_app_token()
    and private.can_see_assignment(p_assignment_id)
    and (p_before is null or i.created_at < p_before)
  order by i.created_at desc
  limit least(greatest(p_limit, 1), 100)
$$;

-- 6. Rows an app may change, per student --------------------------------------------------
-- Counted per row, so one bulk insert can't get past it. A refused statement rolls back
-- together with its own counting; the rows accepted before it stay counted.
-- PT429 makes the Data API answer with HTTP 429.
create function private.limit_app_token_writes()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_user text := (select auth.uid())::text;
begin
  if not private.is_app_token() then
    return new;
  end if;
  -- "Ignored" hides an assignment, which for the student is close to deleting it.
  if tg_table_name = 'assignment_states' then
    if new.status::text = 'ignored' and (tg_op = 'INSERT' or old.status::text <> 'ignored') then
      raise exception 'not allowed for connected apps' using errcode = '42501';
    end if;
  end if;
  if not (public.rate_limit_hit('app.rows.min:u:' || v_user, 60, 60) ->> 'allowed')::boolean
     or not (public.rate_limit_hit('app.rows.day:u:' || v_user, 86400, 300) ->> 'allowed')::boolean then
    raise exception 'too many changes from connected apps' using errcode = 'PT429';
  end if;
  return new;
end;
$$;
revoke all on function private.limit_app_token_writes() from public, anon, authenticated;

create trigger app_token_writes before insert or update on public.custom_tasks
  for each row execute function private.limit_app_token_writes();
create trigger app_token_writes before insert or update on public.work_blocks
  for each row execute function private.limit_app_token_writes();
create trigger app_token_writes before insert or update on public.assignment_states
  for each row execute function private.limit_app_token_writes();
create trigger app_token_writes before insert or update on public.personal_estimates
  for each row execute function private.limit_app_token_writes();

-- Undo (turn the OAuth server off first: without these limits an app token is a full user token):
--   do $undo$ declare r record; begin
--     for r in select tablename, policyname from pg_policies where schemaname = 'public'
--       and policyname in ('app_select','app_insert','app_update','app_delete','app_none')
--     loop execute format('drop policy %I on public.%I', r.policyname, r.tablename); end loop;
--   end $undo$;
--   drop trigger app_token_writes on public.custom_tasks;
--   drop trigger app_token_writes on public.work_blocks;
--   drop trigger app_token_writes on public.assignment_states;
--   drop trigger app_token_writes on public.personal_estimates;
--   drop function private.limit_app_token_writes();
--   drop function public.app_session_active();
--   Restore private.can_see_assignment (20261215220319_rls.sql) and
--   public.get_assignment_insights (20261215220321_functions.sql), then:
--   drop function private.app_token_alive(), private.is_app_token();
