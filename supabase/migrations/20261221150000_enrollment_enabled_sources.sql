-- Some sources are off by default for some courses (GR++ outside CS: 234xxx / 236xxx).
-- enabled_sources records an explicit "on" for such a source, as muted_sources records an
-- explicit "off" for a source that is on by default. The defaults live in
-- shared/domain/source-choice.ts.
alter table public.enrollments
  add column enabled_sources public.assignment_source[] not null default '{}';

grant update (enabled_sources) on public.enrollments to authenticated;
