-- Cheesefork++ · privileges and row-level security (PRD §11.3, correction C6)
--
-- Model: the browser never talks to Supabase. Route Handlers use either a
-- user-scoped client (role "authenticated", RLS applies) or the service-role
-- client (ingestion, Vault, admin). "anon" gets nothing at all.
-- Default privileges are revoked, so every future table or function must be
-- granted explicitly in its own migration.

-- 1. Start from zero ---------------------------------------------------------
revoke all on all tables    in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke all on all functions in schema public from anon, authenticated, public;
alter default privileges in schema public revoke all on tables    from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated, public;

grant usage on schema public to authenticated, service_role;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

-- 2. Helpers in the non-exposed "private" schema ------------------------------
-- SECURITY DEFINER so policies can consult other RLS-protected tables without
-- recursion. Each one is keyed on auth.uid() and returns only the caller's data.
grant usage on schema private to authenticated, service_role;

create function private.my_course_ids()
returns setof uuid
language sql stable security definer
set search_path = ''
as $$
  select e.course_id from public.enrollments e where e.user_id = (select auth.uid())
$$;

create function private.my_group_ids()
returns setof uuid
language sql stable security definer
set search_path = ''
as $$
  select m.group_id from public.partner_members m where m.user_id = (select auth.uid())
$$;

create function private.can_see_assignment(p_assignment_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.assignments a
    join public.enrollments e on e.course_id = a.course_id
    where a.id = p_assignment_id and e.user_id = (select auth.uid())
  )
$$;

create function private.can_see_insight(p_insight_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.insights i
    join public.assignments a on a.id = i.assignment_id
    join public.enrollments e on e.course_id = a.course_id
    where i.id = p_insight_id
      and e.user_id = (select auth.uid())
      and i.deleted_at is null
      and i.hidden_at is null
  )
$$;

create function private.is_verified()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.technion_verified_at is not null
      and p.role in ('verified','moderator','admin')
      and p.deleted_at is null
  )
$$;

create function private.owns_task(p_task_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.custom_tasks t
    where t.id = p_task_id and t.user_id = (select auth.uid())
  )
$$;

revoke all on all functions in schema private from public, anon;
grant execute on function
  private.my_course_ids(), private.my_group_ids(), private.can_see_assignment(uuid),
  private.can_see_insight(uuid), private.is_verified(), private.owns_task(uuid)
to authenticated, service_role;
-- The courses trigger (security invoker) calls this as the inserting role.
grant execute on function private.course_color_index(text) to service_role;

-- 3. Enable RLS everywhere ----------------------------------------------------
alter table public.semesters                 enable row level security;
alter table public.profiles                  enable row level security;
alter table public.courses                   enable row level security;
alter table public.enrollments               enable row level security;
alter table public.feeds                     enable row level security;
alter table public.assignments               enable row level security;
alter table public.assignment_versions       enable row level security;
alter table public.user_assignment_overrides enable row level security;
alter table public.feed_observations         enable row level security;
alter table public.custom_tasks              enable row level security;
alter table public.partner_groups            enable row level security;
alter table public.partner_members           enable row level security;
alter table public.partner_invites           enable row level security;
alter table public.assignment_states         enable row level security;
alter table public.personal_estimates        enable row level security;
alter table public.work_blocks               enable row level security;
alter table public.calendar_events           enable row level security;
alter table public.google_integrations       enable row level security;
alter table public.ics_out_tokens            enable row level security;
alter table public.ratings                   enable row level security;
alter table public.insights                  enable row level security;
alter table public.insight_votes             enable row level security;
alter table public.reports                   enable row level security;
alter table public.assignment_stats          enable row level security;
alter table public.notifications             enable row level security;
alter table public.push_subscriptions        enable row level security;
alter table public.technion_otps             enable row level security;
alter table public.idempotency_keys          enable row level security;
alter table public.rate_limits               enable row level security;
alter table public.ingest_runs               enable row level security;
alter table public.audit_log                 enable row level security;
alter table public.app_config                enable row level security;
-- Service-only tables (no grants, no policies): feed_observations, assignment_stats,
-- technion_otps, idempotency_keys, rate_limits, ingest_runs, audit_log, app_config.

-- 4. Grants + policies, table by table ----------------------------------------

-- Catalog: readable by any signed-in user, written by the service only.
grant select on public.semesters, public.courses to authenticated;
create policy semesters_read on public.semesters for select to authenticated using (true);
create policy courses_read   on public.courses   for select to authenticated using (true);

-- Profiles: own row. role / technion_* / deleted_at are not updatable by users
-- (column-level grant), so only the service can change them.
grant select on public.profiles to authenticated;
grant update (display_name, avatar_url, locale, grammatical_gender, theme,
              current_semester, prefs, integrity_ack_at, onboarded_at)
  on public.profiles to authenticated;
create policy profiles_select_own on public.profiles for select to authenticated
  using (id = (select auth.uid()));
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- Enrollments: own.
grant select, insert, delete on public.enrollments to authenticated;
grant update (color_override, hidden) on public.enrollments to authenticated;
create policy enrollments_select_own on public.enrollments for select to authenticated
  using (user_id = (select auth.uid()));
create policy enrollments_insert_own on public.enrollments for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy enrollments_update_own on public.enrollments for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy enrollments_delete_own on public.enrollments for delete to authenticated
  using (user_id = (select auth.uid()));

-- Feeds: read own. Create/delete only through service-role RPCs (C6).
grant select on public.feeds to authenticated;
create policy feeds_select_own on public.feeds for select to authenticated
  using (user_id = (select auth.uid()));

-- Assignments and their history: visible when enrolled in the course.
grant select on public.assignments, public.assignment_versions to authenticated;
create policy assignments_select_enrolled on public.assignments for select to authenticated
  using (course_id in (select private.my_course_ids()));
create policy assignment_versions_select_enrolled on public.assignment_versions for select to authenticated
  using (private.can_see_assignment(assignment_id));

-- Overrides: read own; users manage only their manual ones.
grant select, insert, update, delete on public.user_assignment_overrides to authenticated;
create policy overrides_select_own on public.user_assignment_overrides for select to authenticated
  using (user_id = (select auth.uid()));
create policy overrides_insert_manual on public.user_assignment_overrides for insert to authenticated
  with check (user_id = (select auth.uid()) and origin = 'manual' and private.can_see_assignment(assignment_id));
create policy overrides_update_manual on public.user_assignment_overrides for update to authenticated
  using (user_id = (select auth.uid()) and origin = 'manual')
  with check (user_id = (select auth.uid()) and origin = 'manual');
create policy overrides_delete_manual on public.user_assignment_overrides for delete to authenticated
  using (user_id = (select auth.uid()) and origin = 'manual');

-- Custom tasks: own.
grant select, insert, update, delete on public.custom_tasks to authenticated;
create policy custom_tasks_select_own on public.custom_tasks for select to authenticated
  using (user_id = (select auth.uid()));
create policy custom_tasks_insert_own on public.custom_tasks for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy custom_tasks_update_own on public.custom_tasks for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy custom_tasks_delete_own on public.custom_tasks for delete to authenticated
  using (user_id = (select auth.uid()));

-- Partners (M2): members read their groups; writes go through the service.
grant select on public.partner_groups, public.partner_members to authenticated;
grant select (id, inviter_id, group_id, assignment_id, course_id, email, expires_at, used_at, created_at)
  on public.partner_invites to authenticated;
create policy partner_groups_select_member on public.partner_groups for select to authenticated
  using (id in (select private.my_group_ids()));
create policy partner_members_select_member on public.partner_members for select to authenticated
  using (group_id in (select private.my_group_ids()));
create policy partner_invites_select_inviter on public.partner_invites for select to authenticated
  using (inviter_id = (select auth.uid()));

-- Working state: own, or the state of a group the user belongs to.
grant select, insert, update, delete on public.assignment_states to authenticated;
create policy states_select on public.assignment_states for select to authenticated
  using (owner_user_id = (select auth.uid()) or owner_group_id in (select private.my_group_ids()));
create policy states_insert on public.assignment_states for insert to authenticated
  with check (
    (owner_user_id = (select auth.uid()) or owner_group_id in (select private.my_group_ids()))
    and (
      (assignment_id is not null and private.can_see_assignment(assignment_id))
      or (task_id is not null and private.owns_task(task_id))
    )
  );
create policy states_update on public.assignment_states for update to authenticated
  using (owner_user_id = (select auth.uid()) or owner_group_id in (select private.my_group_ids()))
  with check (owner_user_id = (select auth.uid()) or owner_group_id in (select private.my_group_ids()));
create policy states_delete_own on public.assignment_states for delete to authenticated
  using (owner_user_id = (select auth.uid()));

-- Personal estimates: own.
grant select, insert, update, delete on public.personal_estimates to authenticated;
create policy estimates_select_own on public.personal_estimates for select to authenticated
  using (user_id = (select auth.uid()));
create policy estimates_insert_own on public.personal_estimates for insert to authenticated
  with check (user_id = (select auth.uid()) and private.can_see_assignment(assignment_id));
create policy estimates_update_own on public.personal_estimates for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy estimates_delete_own on public.personal_estimates for delete to authenticated
  using (user_id = (select auth.uid()));

-- Work blocks: own, and only for something the user can see.
grant select, insert, delete on public.work_blocks to authenticated;
grant update (starts_at, ends_at, note, done) on public.work_blocks to authenticated;
create policy work_blocks_select_own on public.work_blocks for select to authenticated
  using (user_id = (select auth.uid()));
create policy work_blocks_insert_own on public.work_blocks for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (
      (assignment_id is not null and private.can_see_assignment(assignment_id))
      or (task_id is not null and private.owns_task(task_id))
    )
  );
create policy work_blocks_update_own on public.work_blocks for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy work_blocks_delete_own on public.work_blocks for delete to authenticated
  using (user_id = (select auth.uid()));

-- Calendar layers: read own; written by ingestion.
grant select on public.calendar_events to authenticated;
create policy calendar_events_select_own on public.calendar_events for select to authenticated
  using (user_id = (select auth.uid()));

-- Integrations and tokens: read own, without secret pointers or hashes.
grant select (user_id, google_sub, write_calendar_id, overlay_calendar_ids, status, connected_at)
  on public.google_integrations to authenticated;
create policy google_integrations_select_own on public.google_integrations for select to authenticated
  using (user_id = (select auth.uid()));
grant select (id, user_id, include_lessons, created_at, revoked_at) on public.ics_out_tokens to authenticated;
create policy ics_out_tokens_select_own on public.ics_out_tokens for select to authenticated
  using (user_id = (select auth.uid()));

-- Community (M2). Others' rows are read only through definer functions that
-- enforce k-anonymity and strip anonymous authors.
grant select, insert on public.ratings to authenticated;
grant update (difficulty, hours) on public.ratings to authenticated;
create policy ratings_select_own on public.ratings for select to authenticated
  using (user_id = (select auth.uid()));
create policy ratings_insert_verified on public.ratings for insert to authenticated
  with check (user_id = (select auth.uid()) and (select private.is_verified()) and private.can_see_assignment(assignment_id));
create policy ratings_update_own on public.ratings for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

grant select, insert on public.insights to authenticated;
grant update (body, tag, is_anonymous, edited_at, deleted_at) on public.insights to authenticated;
create policy insights_select_own on public.insights for select to authenticated
  using (author_id = (select auth.uid()));
create policy insights_insert_verified on public.insights for insert to authenticated
  with check (author_id = (select auth.uid()) and (select private.is_verified()) and private.can_see_assignment(assignment_id));
create policy insights_update_own on public.insights for update to authenticated
  using (author_id = (select auth.uid())) with check (author_id = (select auth.uid()));

grant select, insert, update, delete on public.insight_votes to authenticated;
create policy insight_votes_select_own on public.insight_votes for select to authenticated
  using (user_id = (select auth.uid()));
create policy insight_votes_insert_verified on public.insight_votes for insert to authenticated
  with check (user_id = (select auth.uid()) and (select private.is_verified()) and private.can_see_insight(insight_id));
create policy insight_votes_update_own on public.insight_votes for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy insight_votes_delete_own on public.insight_votes for delete to authenticated
  using (user_id = (select auth.uid()));

grant select, insert on public.reports to authenticated;
create policy reports_select_own on public.reports for select to authenticated
  using (reporter_id = (select auth.uid()));
create policy reports_insert_enrolled on public.reports for insert to authenticated
  with check (reporter_id = (select auth.uid()) and private.can_see_insight(insight_id));

-- Notifications: read own, mark read.
grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;
create policy notifications_select_own on public.notifications for select to authenticated
  using (user_id = (select auth.uid()));
create policy notifications_update_own on public.notifications for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

grant select, insert, delete on public.push_subscriptions to authenticated;
create policy push_subscriptions_select_own on public.push_subscriptions for select to authenticated
  using (user_id = (select auth.uid()));
create policy push_subscriptions_insert_own on public.push_subscriptions for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy push_subscriptions_delete_own on public.push_subscriptions for delete to authenticated
  using (user_id = (select auth.uid()));
