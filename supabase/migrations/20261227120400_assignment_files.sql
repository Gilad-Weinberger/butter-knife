-- SUMMARY: Adds one new, empty table with the list of files Moodle has for each student's assignments
-- (names, sizes and Moodle addresses; never the files themselves), filled by every Moodle sync, so the
-- popup shows them at once. Nothing existing changes.

create table public.assignment_files (
  user_id       uuid not null references public.profiles (id) on delete cascade,
  assignment_id uuid not null references public.assignments (id) on delete cascade,
  -- The connection that found them: disconnecting Moodle deletes the list.
  feed_id       uuid not null references public.feeds (id) on delete cascade,
  course_url    text not null check (length(course_url) <= 500),
  -- [{item, name, size, url, origin}]
  files         jsonb not null default '[]' check (jsonb_typeof(files) = 'array' and jsonb_array_length(files) <= 50),
  fetched_at    timestamptz not null default now(),
  primary key (user_id, assignment_id)
);
create index assignment_files_assignment_idx on public.assignment_files (assignment_id);
create index assignment_files_feed_idx on public.assignment_files (feed_id);

-- Students read their own list. Only the server writes: an address in here is one it will fetch.
alter table public.assignment_files enable row level security;
revoke all on public.assignment_files from anon, authenticated;
grant all on public.assignment_files to service_role;
grant select on public.assignment_files to authenticated;

create policy assignment_files_select_own on public.assignment_files for select to authenticated
  using (user_id = (select auth.uid()));
create policy app_none on public.assignment_files as restrictive for all to authenticated
  using (not (select private.is_app_token())) with check (not (select private.is_app_token()));

-- Undo: drop table public.assignment_files;
