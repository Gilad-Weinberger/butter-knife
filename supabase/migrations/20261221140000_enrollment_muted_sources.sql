-- Per-course source choice: a student can drop one source's assignments for one course
-- (say GR++ for a course where GR++ disagrees with Moodle) and keep it for the others.
-- Assignments stay canonical and shared; this only filters what this student sees.
alter table public.enrollments
  add column muted_sources public.assignment_source[] not null default '{}';

grant update (muted_sources) on public.enrollments to authenticated;
