-- The student's Technion faculty, picked in onboarding and in Settings → Account. It decides
-- which tools are offered (grades.cs is for Computer Science). The list of values lives in the
-- app (shared/domain/faculty.ts), so a new faculty needs no migration. Null: not set yet.
alter table public.profiles
  add column faculty text
  constraint profiles_faculty_format check (faculty ~ '^[a-z_]{2,40}$');

-- Profiles are updatable column by column; profiles_update_own keeps it to the own row.
grant update (faculty) on public.profiles to authenticated;
