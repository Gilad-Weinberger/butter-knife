-- S14: removes all development and test data before real users arrive.
-- Run ONLY when the project owner asks. Deletes:
--   * every auth user with an @dev.cfpp.local email (dev-login users, e2e sign-ups),
--     which cascades to their profiles, feeds (and Vault secrets), states, blocks, etc.
--   * stub courses created from fixture feeds that no longer have assignments
-- The catalog (semesters, catalog courses) and app_config are kept. So is the Chrome Web Store
-- reviewer account, reviewer@dev.cfpp.local, with its tasks and work blocks
-- (docs/extension-publishing.md): Google signs in with it on every review.
begin;

delete from auth.users
where email like '%@dev.cfpp.local'
  and email <> 'reviewer@dev.cfpp.local';

delete from public.assignments a
where not exists (select 1 from public.feed_observations o where o.assignment_id = a.id)
  and not exists (select 1 from public.assignment_states s where s.assignment_id = a.id)
  and a.source <> 'manual';

delete from public.courses c
where c.origin = 'feed'
  and not exists (select 1 from public.assignments a where a.course_id = c.id)
  and not exists (select 1 from public.enrollments e where e.course_id = c.id);

select
  (select count(*) from auth.users where email like '%@dev.cfpp.local' and email <> 'reviewer@dev.cfpp.local') as dev_users_left,
  (select count(*) from auth.users where email = 'reviewer@dev.cfpp.local') as reviewer_kept,
  (select count(*) from public.courses where origin = 'feed') as stub_courses_left;
commit;
