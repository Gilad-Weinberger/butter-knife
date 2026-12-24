-- SUMMARY: lets a student have up to 3 faculties. Adds one column to profiles and copies each
-- student's current faculty into it. The old column stays, so the live site keeps working.
--
-- profiles.faculty stays and holds the first choice. Until every server runs the new code, the old
-- code may change faculty alone: when faculty isn't in faculties, faculty wins
-- (readFaculties() in shared/domain/faculty.ts).

alter table public.profiles
  add column faculties text[] not null default '{}'
  constraint profiles_faculties_check check (
    cardinality(faculties) <= 3
    and array_position(faculties, null) is null
    and array_to_string(faculties, ',') ~ '^([a-z_]{2,40}(,[a-z_]{2,40}){0,2})?$'
    and (cardinality(faculties) < 2 or faculties[1] <> faculties[2])
    and (cardinality(faculties) < 3 or (faculties[3] <> faculties[1] and faculties[3] <> faculties[2]))
  );

update public.profiles set faculties = array[faculty] where faculty is not null;

-- Profiles are updatable column by column; profiles_update_own keeps it to the own row.
grant update (faculties) on public.profiles to authenticated;

-- Undo: alter table public.profiles drop column faculties;
