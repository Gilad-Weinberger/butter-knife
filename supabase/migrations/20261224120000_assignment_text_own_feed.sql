-- Assignment text belongs to the course staff. A student gets it only when one of their own
-- connections (Moodle, GR++) delivered that assignment; classmates see title, dates and link.
--
-- Apply AFTER the matching code is deployed: older code reads the whole row ("select *"),
-- which this file stops for the text column. Undo: grant select on public.assignments to authenticated.

-- 1. No direct reading of the text. The hash stays readable: it only says that the text changed.
revoke select on public.assignments from authenticated;
grant select (
  id, semester, course_id, source, external_id, title, description_hash, url,
  opens_at, due_at, due_changed_at, first_seen_at, updated_at, removed_at
) on public.assignments to authenticated;

-- 2. The text, for a student whose own feed reported the assignment.
-- can_see_assignment also covers enrollment and disconnected apps (docs/adr/0005).
create function public.assignment_text(p_assignment_id uuid)
returns text
language sql stable security definer
set search_path = ''
as $$
  select a.description_html
  from public.assignments a
  where a.id = p_assignment_id
    and private.can_see_assignment(p_assignment_id)
    and exists (
      select 1
      from public.feed_observations o
      join public.feeds f on f.id = o.feed_id
      where o.assignment_id = a.id
        and f.user_id = (select auth.uid())
    )
$$;
revoke all on function public.assignment_text(uuid) from public, anon;
grant execute on function public.assignment_text(uuid) to authenticated;
