-- SUMMARY: remembers which course file a student picked as an assignment's file. One new table;
-- nothing existing is changed.
--
-- Most courses put the questions PDF next to the assignment, not on it, so the site guesses
-- (shared/domain/moodle-files.ts) and the student can correct it. Only Moodle's item numbers are
-- stored, never a file or its name. An empty list means "none of these".

create table public.assignment_file_choices (
  user_id       uuid not null references public.profiles (id) on delete cascade,
  assignment_id uuid not null references public.assignments (id) on delete cascade,
  module_ids    bigint[] not null default '{}' check (cardinality(module_ids) <= 5 and array_position(module_ids, null) is null),
  updated_at    timestamptz not null default now(),
  primary key (user_id, assignment_id)
);
create index assignment_file_choices_assignment_idx on public.assignment_file_choices (assignment_id);

alter table public.assignment_file_choices enable row level security;
revoke all on public.assignment_file_choices from anon, authenticated;
grant all on public.assignment_file_choices to service_role;
grant select, insert, delete on public.assignment_file_choices to authenticated;
-- user_id and assignment_id are here because an upsert sets every column it sends; the policy keeps the row the student's own.
grant update (user_id, assignment_id, module_ids, updated_at) on public.assignment_file_choices to authenticated;

create policy file_choices_select_own on public.assignment_file_choices for select to authenticated
  using (user_id = (select auth.uid()));
create policy file_choices_insert_own on public.assignment_file_choices for insert to authenticated
  with check (user_id = (select auth.uid()) and private.can_see_assignment(assignment_id));
create policy file_choices_update_own on public.assignment_file_choices for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()) and private.can_see_assignment(assignment_id));
create policy file_choices_delete_own on public.assignment_file_choices for delete to authenticated
  using (user_id = (select auth.uid()));
create policy app_none on public.assignment_file_choices as restrictive for all to authenticated
  using (not (select private.is_app_token())) with check (not (select private.is_app_token()));

-- Undo: drop table public.assignment_file_choices;
