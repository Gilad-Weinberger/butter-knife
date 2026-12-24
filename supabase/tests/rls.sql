-- Row-level security and privilege tests (plan S11).
-- Runs inside ONE transaction that is rolled back: it creates two throwaway auth
-- users, data for them, checks what each role can and can't do, and leaves nothing.
-- Output: one row per check with pass = true/false.
begin;

create temp table _r (label text, got text, expected text) on commit drop;
grant all on _r to anon, authenticated, service_role;

-- Runs one statement as the current role and records "ok:<rows>" or "err:<sqlstate>".
create function pg_temp.t(p_label text, p_sql text, p_expected text) returns void language plpgsql as $$
declare n int;
begin
  execute p_sql;
  get diagnostics n = row_count;
  insert into _r values (p_label, 'ok:' || n, p_expected);
exception when others then
  insert into _r values (p_label, 'err:' || sqlstate, p_expected);
end $$;
-- Records the value of a scalar query.
create function pg_temp.v(p_label text, p_sql text, p_expected text) returns void language plpgsql as $$
declare x text;
begin
  execute p_sql into x;
  insert into _r values (p_label, coalesce(x, 'null'), p_expected);
exception when others then
  insert into _r values (p_label, 'err:' || sqlstate, p_expected);
end $$;
grant execute on function pg_temp.t(text, text, text), pg_temp.v(text, text, text) to anon, authenticated, service_role;

-- Fixtures (as postgres) ------------------------------------------------------
insert into auth.users (id, email, raw_user_meta_data) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'rls-a@dev.cfpp.local', '{"full_name":"RLS A"}'),
  ('bbbbbbbb-0000-4000-8000-000000000002', 'rls-b@dev.cfpp.local', '{"full_name":"RLS B"}');

create temp table _ids on commit drop as
select (select id from public.courses where semester = '202601' order by number limit 1) as course_id;
grant select on _ids to anon, authenticated;

insert into public.enrollments (user_id, course_id, source)
select 'aaaaaaaa-0000-4000-8000-000000000001', course_id, 'manual' from _ids;

insert into public.assignments (id, semester, course_id, source, external_id, title, due_at)
select 'cccccccc-0000-4000-8000-000000000003', '202601', course_id, 'manual', 'rls-test', 'RLS test HW', now() + interval '3 days' from _ids;

insert into public.feeds (id, user_id, kind, semester, secret_id, display_mask, host)
values ('dddddddd-0000-4000-8000-000000000004', 'bbbbbbbb-0000-4000-8000-000000000002', 'moodle', '202601', gen_random_uuid(), 'mask', 'moodle26.technion.ac.il');

-- Assignment text (20261224120000): A's own feed reports it; C is enrolled but no feed of theirs does.
insert into auth.users (id, email, raw_user_meta_data) values
  ('aaaaaaaa-0000-4000-8000-00000000000c', 'rls-c@dev.cfpp.local', '{"full_name":"RLS C"}');
insert into public.enrollments (user_id, course_id, source)
select 'aaaaaaaa-0000-4000-8000-00000000000c', course_id, 'manual' from _ids;
update public.assignments set description_html = '<p>staff text</p>' where id = 'cccccccc-0000-4000-8000-000000000003';
insert into public.feeds (id, user_id, kind, semester, secret_id, display_mask, host)
values ('dddddddd-0000-4000-8000-00000000000a', 'aaaaaaaa-0000-4000-8000-000000000001', 'moodle', '202601', gen_random_uuid(), 'mask', 'moodle26.technion.ac.il');
insert into public.feed_observations (feed_id, assignment_id, due_at)
values ('dddddddd-0000-4000-8000-00000000000a', 'cccccccc-0000-4000-8000-000000000003', now() + interval '3 days');

insert into public.assignment_states (assignment_id, owner_user_id, status, progress)
values ('cccccccc-0000-4000-8000-000000000003', 'aaaaaaaa-0000-4000-8000-000000000001', 'in_progress', 30);

insert into public.notifications (user_id, kind, payload)
values ('aaaaaaaa-0000-4000-8000-000000000001', 'test', '{}');

-- anon -----------------------------------------------------------------------
set local role anon;
select pg_temp.t('anon cannot read profiles', 'select * from public.profiles', 'err:42501');
select pg_temp.t('anon cannot read courses', 'select * from public.courses', 'err:42501');
select pg_temp.t('anon cannot call assignment_text', $q$select public.assignment_text('cccccccc-0000-4000-8000-000000000003')$q$, 'err:42501');
select pg_temp.t('anon cannot call rate_limit_hit', $q$select public.rate_limit_hit('x', 60, 1)$q$, 'err:42501');
reset role;

-- user A ---------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);

select pg_temp.v('A sees only own profile', 'select count(*) from public.profiles', '1');
select pg_temp.t('A updates own display_name', $q$update public.profiles set display_name = 'A2' where id = 'aaaaaaaa-0000-4000-8000-000000000001'$q$, 'ok:1');
select pg_temp.t('A updates own faculty', $q$update public.profiles set faculty = 'computer_science' where id = 'aaaaaaaa-0000-4000-8000-000000000001'$q$, 'ok:1');
select pg_temp.t('A cannot store a malformed faculty', $q$update public.profiles set faculty = 'Not A Code' where id = 'aaaaaaaa-0000-4000-8000-000000000001'$q$, 'err:23514');
select pg_temp.t('A picks three faculties', $q$update public.profiles set faculties = '{physics,mathematics,computer_science}' where id = 'aaaaaaaa-0000-4000-8000-000000000001'$q$, 'ok:1');
select pg_temp.t('A cannot pick four faculties', $q$update public.profiles set faculties = '{physics,mathematics,computer_science,other}' where id = 'aaaaaaaa-0000-4000-8000-000000000001'$q$, 'err:23514');
select pg_temp.t('A cannot pick one faculty twice', $q$update public.profiles set faculties = '{physics,other,physics}' where id = 'aaaaaaaa-0000-4000-8000-000000000001'$q$, 'err:23514');
select pg_temp.t('A cannot store an empty name in the list', $q$update public.profiles set faculties = '{physics,null}' where id = 'aaaaaaaa-0000-4000-8000-000000000001'$q$, 'err:23514');
select pg_temp.t('A cannot store a malformed faculty in the list', $q$update public.profiles set faculties = '{"a,b c"}' where id = 'aaaaaaaa-0000-4000-8000-000000000001'$q$, 'err:23514');
select pg_temp.t('A cannot update B faculties', $q$update public.profiles set faculties = '{other}' where id = 'bbbbbbbb-0000-4000-8000-000000000002'$q$, 'ok:0');
select pg_temp.t('A cannot update B faculty', $q$update public.profiles set faculty = 'other' where id = 'bbbbbbbb-0000-4000-8000-000000000002'$q$, 'ok:0');
select pg_temp.t('A cannot change own role', $q$update public.profiles set role = 'admin' where id = 'aaaaaaaa-0000-4000-8000-000000000001'$q$, 'err:42501');
select pg_temp.t('A cannot verify themselves', $q$update public.profiles set technion_verified_at = now() where id = 'aaaaaaaa-0000-4000-8000-000000000001'$q$, 'err:42501');
select pg_temp.t('A cannot update B profile', $q$update public.profiles set display_name = 'x' where id = 'bbbbbbbb-0000-4000-8000-000000000002'$q$, 'ok:0');
select pg_temp.v('A reads the catalog', 'select (count(*) > 0)::text from public.courses', 'true');
select pg_temp.t('A cannot write the catalog', $q$update public.courses set name_he = 'x'$q$, 'err:42501');
select pg_temp.t('A cannot read the text column directly', 'select description_html from public.assignments', 'err:42501');
select pg_temp.v('A gets the text their own feed delivered', $q$select public.assignment_text('cccccccc-0000-4000-8000-000000000003')$q$, '<p>staff text</p>');
select pg_temp.v('A sees enrolled-course assignment', 'select count(*) from public.assignments', '1');
select pg_temp.v('A sees no feeds of B', 'select count(*) from public.feeds', '0');
select pg_temp.t('A cannot insert a feed', $q$insert into public.feeds (user_id, kind, secret_id, display_mask, host) values ('aaaaaaaa-0000-4000-8000-000000000001', 'moodle', gen_random_uuid(), 'm', 'h')$q$, 'err:42501');
select pg_temp.v('A sees own state', 'select count(*) from public.assignment_states', '1');
select pg_temp.t('A adds a work block', $q$insert into public.work_blocks (user_id, assignment_id, starts_at, ends_at) values ('aaaaaaaa-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000003', now(), now() + interval '1 hour')$q$, 'ok:1');
select pg_temp.t('A cannot add a block for B', $q$insert into public.work_blocks (user_id, assignment_id, starts_at, ends_at) values ('bbbbbbbb-0000-4000-8000-000000000002', 'cccccccc-0000-4000-8000-000000000003', now(), now() + interval '1 hour')$q$, 'err:42501');
select pg_temp.t('A adds a manual override', $q$insert into public.user_assignment_overrides (user_id, assignment_id, due_at, origin) values ('aaaaaaaa-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000003', now() + interval '5 days', 'manual')$q$, 'ok:1');
select pg_temp.t('A cannot forge a feed override', $q$update public.user_assignment_overrides set origin = 'feed'$q$, 'err:42501');
select pg_temp.t('A cannot enroll B', $q$insert into public.enrollments (user_id, course_id, source) select 'bbbbbbbb-0000-4000-8000-000000000002', course_id, 'manual' from _ids$q$, 'err:42501');
select pg_temp.t('A marks a notification read', $q$update public.notifications set read_at = now()$q$, 'ok:1');
select pg_temp.t('A cannot edit notification payload', $q$update public.notifications set payload = '{"x":1}'$q$, 'err:42501');
select pg_temp.t('A cannot read feed_observations', 'select * from public.feed_observations', 'err:42501');
select pg_temp.t('A cannot read app_config', 'select * from public.app_config', 'err:42501');
select pg_temp.t('A cannot read rate_limits', 'select * from public.rate_limits', 'err:42501');
select pg_temp.t('A cannot read a feed secret', $q$select public.read_feed_secret('dddddddd-0000-4000-8000-000000000004')$q$, 'err:42501');
select pg_temp.t('A cannot create a feed via RPC', $q$select public.create_feed('aaaaaaaa-0000-4000-8000-000000000001', 'moodle', '202601', 's', 'm', 'h')$q$, 'err:42501');
select pg_temp.t('A cannot store a Moodle token via RPC', $q$select public.create_feed('aaaaaaaa-0000-4000-8000-000000000001', 'moodle_ws', '202601', 's', 'm', 'h')$q$, 'err:42501');
select pg_temp.t('A cannot apply Moodle status', $q$select public.ingest_apply_moodle_status('dddddddd-0000-4000-8000-000000000004', '{}', '{900101}')$q$, 'err:42501');
select pg_temp.t('A cannot read Google secret pointer', 'select refresh_secret_id from public.google_integrations', 'err:42501');
select pg_temp.v('A pulse hides counts below k=5', $q$select coalesce(public.assignment_pulse('cccccccc-0000-4000-8000-000000000003') ->> 'started', 'hidden')$q$, 'hidden');
select pg_temp.v('A pulse reports k', $q$select public.assignment_pulse('cccccccc-0000-4000-8000-000000000003') ->> 'k'$q$, '5');
reset role;

-- user B ---------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-4000-8000-000000000002","role":"authenticated"}', true);

select pg_temp.v('B sees own feed', 'select count(*) from public.feeds', '1');
select pg_temp.v('B gets no text (not enrolled)', $q$select public.assignment_text('cccccccc-0000-4000-8000-000000000003')$q$, 'null');
select pg_temp.v('B does not see A assignment (not enrolled)', 'select count(*) from public.assignments', '0');
select pg_temp.v('B does not see A state', 'select count(*) from public.assignment_states', '0');
select pg_temp.v('B does not see A blocks', 'select count(*) from public.work_blocks', '0');
select pg_temp.v('B does not see A notifications', 'select count(*) from public.notifications', '0');
select pg_temp.t('B cannot add state for unenrolled assignment', $q$insert into public.assignment_states (assignment_id, owner_user_id) values ('cccccccc-0000-4000-8000-000000000003', 'bbbbbbbb-0000-4000-8000-000000000002')$q$, 'err:42501');
select pg_temp.v('B pulse on unenrolled assignment is null', $q$select coalesce(public.assignment_pulse('cccccccc-0000-4000-8000-000000000003')::text, 'null')$q$, 'null');
select pg_temp.t('B cannot delete A state', 'delete from public.assignment_states', 'ok:0');
reset role;

-- connected app (Claude) acting for user A: 20261223120000_app_token_limits.sql ----------
insert into auth.sessions (id, user_id, created_at, updated_at) values ('eeeeeeee-0000-4000-8000-000000000005', 'aaaaaaaa-0000-4000-8000-000000000001', now(), now());
insert into public.custom_tasks (id, user_id, title) values ('ffffffff-0000-4000-8000-000000000006', 'aaaaaaaa-0000-4000-8000-000000000001', 'A task'), ('ffffffff-0000-4000-8000-000000000007', 'bbbbbbbb-0000-4000-8000-000000000002', 'B task');
delete from public.rate_limits where key like 'app.rows.%aaaaaaaa-0000-4000-8000-000000000001';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated","client_id":"99999999-0000-4000-8000-000000000009","session_id":"eeeeeeee-0000-4000-8000-000000000005"}', true);
select pg_temp.v('app: session is active', $q$select public.app_session_active()::text$q$, 'true');
select pg_temp.v('app reads A tasks only', $q$select count(*) from public.custom_tasks$q$, '1');
select pg_temp.v('app reads A assignments', $q$select count(*) from public.assignments$q$, '1');
select pg_temp.v('app reads the pulse', $q$select public.assignment_pulse('cccccccc-0000-4000-8000-000000000003') ->> 'k'$q$, '5');
select pg_temp.t('app edits a task', $q$update public.custom_tasks set title = 'A task 2' where id = 'ffffffff-0000-4000-8000-000000000006'$q$, 'ok:1');
select pg_temp.t('app cannot edit a B task', $q$update public.custom_tasks set title = 'x' where id = 'ffffffff-0000-4000-8000-000000000007'$q$, 'ok:0');
select pg_temp.t('app adds a task', $q$insert into public.custom_tasks (user_id, title) values ('aaaaaaaa-0000-4000-8000-000000000001', 'from app')$q$, 'ok:1');
select pg_temp.t('app adds a work block', $q$insert into public.work_blocks (user_id, task_id, starts_at, ends_at) values ('aaaaaaaa-0000-4000-8000-000000000001', 'ffffffff-0000-4000-8000-000000000006', now(), now() + interval '1 hour')$q$, 'ok:1');
select pg_temp.t('app changes progress', $q$update public.assignment_states set progress = 40$q$, 'ok:1');
select pg_temp.t('app sets an estimate', $q$insert into public.personal_estimates (user_id, assignment_id, hours) values ('aaaaaaaa-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000003', 3)$q$, 'ok:1');
select pg_temp.t('app cannot delete from custom_tasks', $q$delete from public.custom_tasks$q$, 'ok:0');
select pg_temp.t('app cannot delete from work_blocks', $q$delete from public.work_blocks$q$, 'ok:0');
select pg_temp.t('app cannot delete from assignment_states', $q$delete from public.assignment_states$q$, 'ok:0');
select pg_temp.t('app cannot delete from personal_estimates', $q$delete from public.personal_estimates$q$, 'ok:0');
select pg_temp.t('app cannot delete from enrollments', $q$delete from public.enrollments$q$, 'ok:0');
select pg_temp.t('app cannot delete from user_assignment_overrides', $q$delete from public.user_assignment_overrides$q$, 'ok:0');
select pg_temp.t('app cannot soft-delete a task', $q$update public.custom_tasks set deleted_at = now() where id = 'ffffffff-0000-4000-8000-000000000006'$q$, 'err:42501');
select pg_temp.t('app cannot archive a state', $q$update public.assignment_states set archived_at = now()$q$, 'err:42501');
select pg_temp.t('app cannot ignore an assignment', $q$update public.assignment_states set status = 'ignored'$q$, 'err:42501');
select pg_temp.t('app cannot edit the profile', $q$update public.profiles set display_name = 'x'$q$, 'ok:0');
select pg_temp.t('app cannot hide a course', $q$update public.enrollments set hidden = true$q$, 'ok:0');
select pg_temp.t('app cannot enroll', $q$insert into public.enrollments (user_id, course_id, source) select 'aaaaaaaa-0000-4000-8000-000000000001', id, 'manual' from public.courses where id <> (select course_id from _ids) limit 1$q$, 'err:42501');
select pg_temp.v('app sees no notifications', $q$select count(*) from public.notifications$q$, '0');
select pg_temp.t('app cannot add a push subscription', $q$insert into public.push_subscriptions select (jsonb_populate_record(null::public.push_subscriptions, jsonb_build_object('user_id', 'aaaaaaaa-0000-4000-8000-000000000001'))).*$q$, 'err:42501');
select pg_temp.v('app sees no insights', $q$select count(*) from public.get_assignment_insights('cccccccc-0000-4000-8000-000000000003')$q$, '0');
select pg_temp.t('app cannot reset its counter', $q$delete from public.rate_limits$q$, 'err:42501');
select pg_temp.t('app cannot insert 61 rows at once', $q$insert into public.custom_tasks (user_id, title) select 'aaaaaaaa-0000-4000-8000-000000000001', 'bulk ' || n from generate_series(1, 61) n$q$, 'err:PT429');
reset role;
update public.rate_limits set count = 60 where key = 'app.rows.min:u:aaaaaaaa-0000-4000-8000-000000000001';
set local role authenticated;
select pg_temp.t('app is stopped at the minute limit', $q$insert into public.custom_tasks (user_id, title) values ('aaaaaaaa-0000-4000-8000-000000000001', 'one more')$q$, 'err:PT429');
reset role;
update public.rate_limits set count = 0 where key = 'app.rows.min:u:aaaaaaaa-0000-4000-8000-000000000001';
update public.rate_limits set count = 300 where key = 'app.rows.day:u:aaaaaaaa-0000-4000-8000-000000000001';
set local role authenticated;
select pg_temp.t('app is stopped at the day limit', $q$insert into public.custom_tasks (user_id, title) values ('aaaaaaaa-0000-4000-8000-000000000001', 'one more')$q$, 'err:PT429');
reset role;
-- Empty counters, so the checks below are refused by the session rule and not by a limit.
delete from public.rate_limits where key like 'app.rows.%aaaaaaaa-0000-4000-8000-000000000001';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated","client_id":"99999999-0000-4000-8000-000000000009","session_id":"eeeeeeee-0000-4000-8000-00000000dead"}', true);
select pg_temp.v('disconnected app: session is not active', $q$select public.app_session_active()::text$q$, 'false');
select pg_temp.v('disconnected app sees no custom_tasks', $q$select count(*) from public.custom_tasks$q$, '0');
select pg_temp.v('disconnected app sees no assignments', $q$select count(*) from public.assignments$q$, '0');
select pg_temp.v('disconnected app sees no courses', $q$select count(*) from public.courses$q$, '0');
select pg_temp.v('disconnected app sees no profiles', $q$select count(*) from public.profiles$q$, '0');
select pg_temp.v('disconnected app sees no work_blocks', $q$select count(*) from public.work_blocks$q$, '0');
select pg_temp.v('disconnected app gets no text', $q$select public.assignment_text('cccccccc-0000-4000-8000-000000000003')$q$, 'null');
select pg_temp.v('disconnected app gets no pulse', $q$select coalesce(public.assignment_pulse('cccccccc-0000-4000-8000-000000000003')::text, 'null')$q$, 'null');
select pg_temp.t('disconnected app cannot add a task', $q$insert into public.custom_tasks (user_id, title) values ('aaaaaaaa-0000-4000-8000-000000000001', 'x')$q$, 'err:42501');
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);
select pg_temp.v('website: session check passes', $q$select public.app_session_active()::text$q$, 'true');
select pg_temp.t('website is not counted (61 rows at once)', $q$insert into public.custom_tasks (user_id, title) select 'aaaaaaaa-0000-4000-8000-000000000001', 'web ' || n from generate_series(1, 61) n$q$, 'ok:61');
select pg_temp.t('website still deletes a task', $q$delete from public.custom_tasks where id = 'ffffffff-0000-4000-8000-000000000006'$q$, 'ok:1');
select pg_temp.t('website still ignores an assignment', $q$update public.assignment_states set status = 'ignored' where assignment_id is not null$q$, 'ok:1');
reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-00000000000c","role":"authenticated"}', true);
select pg_temp.v('C sees the assignment', 'select count(*) from public.assignments', '1');
select pg_temp.v('C gets no text: no feed of theirs has it', $q$select public.assignment_text('cccccccc-0000-4000-8000-000000000003')$q$, 'null');
reset role;

-- feedback (20261225120000_feedback.sql) --------------------------------------------------
insert into public.feature_requests (id, author_id, title, status, published_at) values
  ('abababab-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', 'rls open', 'open', now()),
  ('abababab-0000-4000-8000-000000000002', 'bbbbbbbb-0000-4000-8000-000000000002', 'rls pending', 'pending', null),
  ('abababab-0000-4000-8000-000000000003', 'bbbbbbbb-0000-4000-8000-000000000002', 'rls done', 'done', now());
insert into public.feedback_questions (id, kind, prompt_he, options, status) values
  ('cdcdcdcd-0000-4000-8000-000000000001', 'single', 'rls open', '[{"id":"o1","he":"a","en":null},{"id":"o2","he":"b","en":null}]', 'open'),
  ('cdcdcdcd-0000-4000-8000-000000000002', 'text', 'rls draft', '[]', 'draft'),
  ('cdcdcdcd-0000-4000-8000-000000000003', 'text', 'rls closed', '[]', 'closed');
set local role anon;
select pg_temp.t('anon cannot read feature_requests', $q$select * from public.feature_requests$q$, 'err:42501');
select pg_temp.t('anon cannot read feature_votes', $q$select * from public.feature_votes$q$, 'err:42501');
select pg_temp.t('anon cannot read feedback_questions', $q$select * from public.feedback_questions$q$, 'err:42501');
select pg_temp.t('anon cannot read feedback_answers', $q$select * from public.feedback_answers$q$, 'err:42501');
select pg_temp.t('anon cannot read feature_comments', $q$select * from public.feature_comments$q$, 'err:42501');
select pg_temp.t('anon cannot read comments', $q$select * from public.get_feature_comments('abababab-0000-4000-8000-000000000001')$q$, 'err:42501');
select pg_temp.t('anon cannot read one request', $q$select * from public.get_feature_request('abababab-0000-4000-8000-000000000001')$q$, 'err:42501');
select pg_temp.t('anon cannot read the feed', $q$select * from public.get_feature_requests()$q$, 'err:42501');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);
select pg_temp.t('A posts a request', $q$insert into public.feature_requests (author_id, title) values ('aaaaaaaa-0000-4000-8000-000000000001', 'rls from A')$q$, 'ok:1');
select pg_temp.t('A cannot post as B', $q$insert into public.feature_requests (author_id, title) values ('bbbbbbbb-0000-4000-8000-000000000002', 'rls forged')$q$, 'err:42501');
select pg_temp.t('A cannot publish their own request', $q$insert into public.feature_requests (author_id, title, status) values ('aaaaaaaa-0000-4000-8000-000000000001', 'rls forged', 'open')$q$, 'err:42501');
select pg_temp.t('A cannot set votes', $q$insert into public.feature_requests (author_id, title, votes) values ('aaaaaaaa-0000-4000-8000-000000000001', 'rls forged', 99)$q$, 'err:42501');
select pg_temp.t('A cannot update a request', $q$update public.feature_requests set status = 'open'$q$, 'err:42501');
select pg_temp.v('A reads only own request rows', $q$select count(*) from public.feature_requests$q$, '1');
select pg_temp.t('A cannot delete a B request', $q$delete from public.feature_requests where id = 'abababab-0000-4000-8000-000000000001'$q$, 'ok:0');
select pg_temp.v('A finds the open request in the feed', $q$select count(*) from public.get_feature_requests('all', 'new', 51, 0) where id = 'abababab-0000-4000-8000-000000000001' and not mine and not voted$q$, '1');
select pg_temp.v('the feed leaves out pending requests', $q$select count(*) from public.get_feature_requests('all', 'new', 51, 0) where id = 'abababab-0000-4000-8000-000000000002'$q$, '0');
select pg_temp.v('the feed has no author', $q$select count(*) from (select to_jsonb(f) as j from public.get_feature_requests('all', 'new', 51, 0) f) x where j ? 'author_id'$q$, '0');
select pg_temp.t('A votes', $q$insert into public.feature_votes (request_id, user_id) values ('abababab-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001')$q$, 'ok:1');
select pg_temp.t('A cannot vote twice', $q$insert into public.feature_votes (request_id, user_id) values ('abababab-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001')$q$, 'err:23505');
select pg_temp.t('A cannot vote for B', $q$insert into public.feature_votes (request_id, user_id) values ('abababab-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002')$q$, 'err:42501');
select pg_temp.t('A cannot vote on a pending request', $q$insert into public.feature_votes (request_id, user_id) values ('abababab-0000-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000001')$q$, 'err:42501');
select pg_temp.t('A cannot vote on a done request', $q$insert into public.feature_votes (request_id, user_id) values ('abababab-0000-4000-8000-000000000003', 'aaaaaaaa-0000-4000-8000-000000000001')$q$, 'err:42501');
select pg_temp.v('the feed shows the vote', $q$select votes || ' ' || voted from public.get_feature_requests('all', 'new', 51, 0) where id = 'abababab-0000-4000-8000-000000000001'$q$, '1 true');
select pg_temp.t('A removes the vote', $q$delete from public.feature_votes$q$, 'ok:1');
select pg_temp.v('the counter goes back', $q$select votes from public.get_feature_requests('all', 'new', 51, 0) where id = 'abababab-0000-4000-8000-000000000001'$q$, '0');
select pg_temp.v('A opens a published request', $q$select title || ' ' || mine from public.get_feature_request('abababab-0000-4000-8000-000000000001')$q$, 'rls open false');
select pg_temp.v('A cannot open a pending request', $q$select count(*) from public.get_feature_request('abababab-0000-4000-8000-000000000002')$q$, '0');
select pg_temp.v('one request has no author', $q$select to_jsonb(f) ? 'author_id' from public.get_feature_request('abababab-0000-4000-8000-000000000001') f$q$, 'false');
select pg_temp.t('A comments', $q$insert into public.feature_comments (request_id, author_id, body) values ('abababab-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', 'first')$q$, 'ok:1');
select pg_temp.t('A comments on a done request', $q$insert into public.feature_comments (request_id, author_id, body) values ('abababab-0000-4000-8000-000000000003', 'aaaaaaaa-0000-4000-8000-000000000001', 'on done')$q$, 'ok:1');
select pg_temp.t('A cannot comment as B', $q$insert into public.feature_comments (request_id, author_id, body) values ('abababab-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', 'forged')$q$, 'err:42501');
select pg_temp.t('A cannot comment on a pending request', $q$insert into public.feature_comments (request_id, author_id, body) values ('abababab-0000-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000001', 'x')$q$, 'err:42501');
select pg_temp.t('an empty comment is refused', $q$insert into public.feature_comments (request_id, author_id, body) values ('abababab-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', '')$q$, 'err:23514');
select pg_temp.t('a long comment is refused', $q$insert into public.feature_comments (request_id, author_id, body) values ('abababab-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', repeat('x', 1001))$q$, 'err:23514');
select pg_temp.t('A cannot edit a comment', $q$update public.feature_comments set body = 'x'$q$, 'err:42501');
select pg_temp.t('A cannot set the counter', $q$update public.feature_requests set comments = 9$q$, 'err:42501');
select pg_temp.v('A sees only open questions', $q$select string_agg(prompt_he, ',') from public.feedback_questions where id in ('cdcdcdcd-0000-4000-8000-000000000001','cdcdcdcd-0000-4000-8000-000000000002','cdcdcdcd-0000-4000-8000-000000000003')$q$, 'rls open');
select pg_temp.t('A answers', $q$insert into public.feedback_answers (question_id, user_id, option_ids) values ('cdcdcdcd-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', '{o1}')$q$, 'ok:1');
select pg_temp.t('A cannot answer twice', $q$insert into public.feedback_answers (question_id, user_id, option_ids) values ('cdcdcdcd-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', '{o1}')$q$, 'err:23505');
select pg_temp.t('A cannot answer for B', $q$insert into public.feedback_answers (question_id, user_id, option_ids) values ('cdcdcdcd-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', '{o1}')$q$, 'err:42501');
select pg_temp.t('A cannot answer a closed question', $q$insert into public.feedback_answers (question_id, user_id, body) values ('cdcdcdcd-0000-4000-8000-000000000003', 'aaaaaaaa-0000-4000-8000-000000000001', 'x')$q$, 'err:42501');
select pg_temp.t('A cannot answer a draft', $q$insert into public.feedback_answers (question_id, user_id, body) values ('cdcdcdcd-0000-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000001', 'x')$q$, 'err:42501');
select pg_temp.t('A cannot change an answer', $q$update public.feedback_answers set option_ids = '{o2}'$q$, 'err:42501');
select pg_temp.t('A cannot set a status', $q$select public.set_feature_request_status('abababab-0000-4000-8000-000000000001', 'done')$q$, 'err:42501');
select pg_temp.t('A cannot open a question', $q$select public.open_feedback_question('cdcdcdcd-0000-4000-8000-000000000002')$q$, 'err:42501');
select pg_temp.t('A cannot read results', $q$select public.feedback_question_results('cdcdcdcd-0000-4000-8000-000000000001')$q$, 'err:42501');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-4000-8000-000000000002","role":"authenticated"}', true);
select pg_temp.v('B does not see A answers', $q$select count(*) from public.feedback_answers$q$, '0');
select pg_temp.t('an empty answer is refused', $q$insert into public.feedback_answers (question_id, user_id, skipped) values ('cdcdcdcd-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', false)$q$, 'err:23514');
select pg_temp.t('B skips', $q$insert into public.feedback_answers (question_id, user_id, skipped) values ('cdcdcdcd-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', true)$q$, 'ok:1');
select pg_temp.t('B comments', $q$insert into public.feature_comments (request_id, author_id, body) values ('abababab-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', 'second')$q$, 'ok:1');
select pg_temp.v('B reads only own comment rows', $q$select count(*) from public.feature_comments$q$, '1');
select pg_temp.v('B reads all comments with names, in order', $q$select string_agg(author_name || ':' || body || ':' || mine, ',' order by id) from public.get_feature_comments('abababab-0000-4000-8000-000000000001')$q$, 'RLS A:first:false,RLS B:second:true');
select pg_temp.v('comments have no author id', $q$select bool_or(to_jsonb(c) ? 'author_id') from public.get_feature_comments('abababab-0000-4000-8000-000000000001') c$q$, 'false');
select pg_temp.v('the next page starts after the last one', $q$select string_agg(body, ',') from public.get_feature_comments('abababab-0000-4000-8000-000000000001', (select min(id) from public.get_feature_comments('abababab-0000-4000-8000-000000000001')))$q$, 'second');
select pg_temp.v('a page has a size', $q$select count(*) from public.get_feature_comments('abababab-0000-4000-8000-000000000001', 0, 1)$q$, '1');
select pg_temp.t('B cannot delete the comment of A', $q$delete from public.feature_comments where body = 'first'$q$, 'ok:0');
select pg_temp.v('the feed counts comments', $q$select comments from public.get_feature_requests('all', 'new', 51, 0) where id = 'abababab-0000-4000-8000-000000000001'$q$, '2');
select pg_temp.t('B deletes own comment', $q$delete from public.feature_comments$q$, 'ok:1');
select pg_temp.v('the comment counter goes down', $q$select comments from public.get_feature_request('abababab-0000-4000-8000-000000000001')$q$, '1');
select pg_temp.v('B sees own pending request', $q$select count(*) from public.feature_requests where id = 'abababab-0000-4000-8000-000000000002'$q$, '1');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated","client_id":"99999999-0000-4000-8000-000000000009","session_id":"eeeeeeee-0000-4000-8000-000000000005"}', true);
select pg_temp.v('app sees no feature_requests', $q$select count(*) from public.feature_requests$q$, '0');
select pg_temp.v('app sees no feature_votes', $q$select count(*) from public.feature_votes$q$, '0');
select pg_temp.v('app sees no feature_comments', $q$select count(*) from public.feature_comments$q$, '0');
select pg_temp.v('app sees no comments', $q$select count(*) from public.get_feature_comments('abababab-0000-4000-8000-000000000001')$q$, '0');
select pg_temp.v('app sees no single request', $q$select count(*) from public.get_feature_request('abababab-0000-4000-8000-000000000001')$q$, '0');
select pg_temp.t('app cannot comment', $q$insert into public.feature_comments (request_id, author_id, body) values ('abababab-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', 'app')$q$, 'err:42501');
select pg_temp.t('app cannot delete a comment', $q$delete from public.feature_comments$q$, 'ok:0');
select pg_temp.v('app sees no feedback_questions', $q$select count(*) from public.feedback_questions$q$, '0');
select pg_temp.v('app sees no feedback_answers', $q$select count(*) from public.feedback_answers$q$, '0');
select pg_temp.v('app sees no feed', $q$select count(*) from public.get_feature_requests()$q$, '0');
select pg_temp.t('app cannot post a request', $q$insert into public.feature_requests (author_id, title) values ('aaaaaaaa-0000-4000-8000-000000000001', 'rls app')$q$, 'err:42501');
select pg_temp.t('app cannot vote', $q$insert into public.feature_votes (request_id, user_id) values ('abababab-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001')$q$, 'err:42501');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-00000000000c","role":"authenticated"}', true);
select pg_temp.t('C votes', $q$insert into public.feature_votes (request_id, user_id) values ('abababab-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-00000000000c')$q$, 'ok:1');
select pg_temp.t('C comments', $q$insert into public.feature_comments (request_id, author_id, body) values ('abababab-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-00000000000c', 'from C')$q$, 'ok:1');
reset role;
select pg_temp.v('the counter includes C', $q$select comments from public.feature_requests where id = 'abababab-0000-4000-8000-000000000001'$q$, '2');
delete from auth.users where id = 'aaaaaaaa-0000-4000-8000-00000000000c';
select pg_temp.v('deleting an account takes its vote back', $q$select votes from public.feature_requests where id = 'abababab-0000-4000-8000-000000000001'$q$, '0');
select pg_temp.v('deleting an account takes its comments along', $q$select comments from public.feature_requests where id = 'abababab-0000-4000-8000-000000000001'$q$, '1');
update public.feature_requests set status = 'hidden' where id = 'abababab-0000-4000-8000-000000000003';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);
select pg_temp.v('a hidden request shows no comments', $q$select count(*) from public.get_feature_comments('abababab-0000-4000-8000-000000000003')$q$, '0');
reset role;
delete from public.feature_requests where id = 'abababab-0000-4000-8000-000000000003';
select pg_temp.v('deleting a request deletes its comments', $q$select count(*) from public.feature_comments where request_id = 'abababab-0000-4000-8000-000000000003'$q$, '0');
set local role service_role;
select pg_temp.t('service deletes a comment', $q$delete from public.feature_comments where request_id = 'abababab-0000-4000-8000-000000000001'$q$, 'ok:1');
select pg_temp.v('service hides a request', $q$select public.set_feature_request_status('abababab-0000-4000-8000-000000000002', 'hidden')$q$, 'true');
select pg_temp.v('hiding notifies nobody', $q$select count(*) from public.notifications where kind = 'request_status' and user_id = 'bbbbbbbb-0000-4000-8000-000000000002'$q$, '0');
select pg_temp.v('service publishes a request', $q$select public.set_feature_request_status('abababab-0000-4000-8000-000000000002', 'planned')$q$, 'true');
select pg_temp.v('the same status again', $q$select public.set_feature_request_status('abababab-0000-4000-8000-000000000002', 'planned')$q$, 'true');
select pg_temp.v('the writer is notified once', $q$select count(*) from public.notifications where kind = 'request_status' and user_id = 'bbbbbbbb-0000-4000-8000-000000000002'$q$, '1');
select pg_temp.v('nobody else is notified', $q$select count(*) from public.notifications where kind = 'request_status' and user_id = 'aaaaaaaa-0000-4000-8000-000000000001'$q$, '0');
select pg_temp.t('nothing goes back to pending', $q$select public.set_feature_request_status('abababab-0000-4000-8000-000000000002', 'pending')$q$, 'err:23514');
select pg_temp.v('results count people', $q$select r ->> 'answered' || '/' || (r ->> 'skipped') || '/' || (r #>> '{counts,o1}') from public.feedback_question_results('cdcdcdcd-0000-4000-8000-000000000001') r$q$, '1/1/1');
select pg_temp.v('service opens a draft', $q$select public.open_feedback_question('cdcdcdcd-0000-4000-8000-000000000002')$q$, 'true');
select pg_temp.v('opening twice is refused', $q$select public.open_feedback_question('cdcdcdcd-0000-4000-8000-000000000002')$q$, 'false');
select pg_temp.v('each student is notified once', $q$select count(*) = (select count(*) from public.profiles where deleted_at is null) from public.notifications where kind = 'question' and payload ->> 'questionId' = 'cdcdcdcd-0000-4000-8000-000000000002'$q$, 'true');
reset role;

-- bug reports, pictures, file choices (20261227120100, 20261227120200, 20261227120300) ------------
insert into public.feedback_images (id, owner_id, path, mime, bytes, width, height) values
  ('12121212-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', 'rls/1.webp', 'image/webp', 10, 5, 5),
  ('12121212-0000-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000001', 'rls/2.webp', 'image/webp', 10, 5, 5),
  ('12121212-0000-4000-8000-000000000003', 'aaaaaaaa-0000-4000-8000-000000000001', 'rls/3.webp', 'image/webp', 10, 5, 5),
  ('12121212-0000-4000-8000-000000000004', 'aaaaaaaa-0000-4000-8000-000000000001', 'rls/4.webp', 'image/webp', 10, 5, 5),
  ('12121212-0000-4000-8000-000000000005', 'bbbbbbbb-0000-4000-8000-000000000002', 'rls/5.webp', 'image/webp', 10, 5, 5),
  ('12121212-0000-4000-8000-000000000006', 'aaaaaaaa-0000-4000-8000-000000000001', 'rls/6.webp', 'image/webp', 10, 5, 5);
create temp table _new (k text primary key, id uuid) on commit drop;
grant all on _new to authenticated, service_role;
set local role service_role;
select pg_temp.t('service saves a request with two pictures', $q$insert into _new select 'request', public.create_feature_request('aaaaaaaa-0000-4000-8000-000000000001', 'rls with pictures', null, array['12121212-0000-4000-8000-000000000002','12121212-0000-4000-8000-000000000001']::uuid[])$q$, 'ok:1');
select pg_temp.t('a used picture is refused', $q$select public.create_feature_request('aaaaaaaa-0000-4000-8000-000000000001', 'rls reuse', null, array['12121212-0000-4000-8000-000000000001']::uuid[])$q$, 'err:23514');
select pg_temp.t('a picture of B is refused', $q$select public.create_bug_report('aaaaaaaa-0000-4000-8000-000000000001', 'rls bug', null, null, array['12121212-0000-4000-8000-000000000005']::uuid[])$q$, 'err:23514');
select pg_temp.t('the same picture twice is refused', $q$select public.create_bug_report('aaaaaaaa-0000-4000-8000-000000000001', 'rls bug', null, null, array['12121212-0000-4000-8000-000000000003','12121212-0000-4000-8000-000000000003']::uuid[])$q$, 'err:23514');
select pg_temp.t('four pictures are refused', $q$select public.create_bug_report('aaaaaaaa-0000-4000-8000-000000000001', 'rls bug', null, null, array['12121212-0000-4000-8000-000000000003','12121212-0000-4000-8000-000000000004','12121212-0000-4000-8000-000000000006','12121212-0000-4000-8000-000000000005']::uuid[])$q$, 'err:23514');
select pg_temp.v('a refused report saves nothing', $q$select count(*) from public.bug_reports where reporter_id = 'aaaaaaaa-0000-4000-8000-000000000001'$q$, '0');
select pg_temp.t('service saves a bug report', $q$insert into _new select 'bug', public.create_bug_report('aaaaaaaa-0000-4000-8000-000000000001', 'rls bug', '/app', 'Chrome', array['12121212-0000-4000-8000-000000000003']::uuid[])$q$, 'ok:1');
select pg_temp.v('service sets a bug status', $q$select public.set_bug_status((select id from _new where k = 'bug'), 'fixed')$q$, 'true');
select pg_temp.v('the same bug status again', $q$select public.set_bug_status((select id from _new where k = 'bug'), 'fixed')$q$, 'true');
select pg_temp.v('the reporter is notified once', $q$select count(*) from public.notifications where kind = 'bug_status' and user_id = 'aaaaaaaa-0000-4000-8000-000000000001'$q$, '1');
select pg_temp.t('an unknown bug status is refused', $q$select public.set_bug_status((select id from _new where k = 'bug'), 'x')$q$, 'err:23514');
select pg_temp.v('publishing the request', $q$select public.set_feature_request_status((select id from _new where k = 'request'), 'open')$q$, 'true');
reset role;
set local role anon;
select pg_temp.t('anon cannot read bug_reports', $q$select * from public.bug_reports$q$, 'err:42501');
select pg_temp.t('anon cannot read feedback_images', $q$select * from public.feedback_images$q$, 'err:42501');
select pg_temp.t('anon cannot read assignment files', $q$select * from public.assignment_files$q$, 'err:42501');
select pg_temp.t('anon cannot read file choices', $q$select * from public.assignment_file_choices$q$, 'err:42501');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-4000-8000-000000000002","role":"authenticated"}', true);
select pg_temp.v('B sees no bug reports of A', $q$select count(*) from public.bug_reports$q$, '0');
select pg_temp.v('B sees only own picture rows', $q$select count(*) from public.feedback_images$q$, '1');
select pg_temp.v('B gets the picture ids of a published request, in order', $q$select images::text from public.get_feature_request((select id from _new where k = 'request'))$q$, '{12121212-0000-4000-8000-000000000002,12121212-0000-4000-8000-000000000001}');
select pg_temp.t('B cannot delete a bug report of A', $q$delete from public.bug_reports$q$, 'ok:0');
select pg_temp.t('B cannot choose files for an assignment they cannot see', $q$insert into public.assignment_file_choices (user_id, assignment_id, module_ids) values ('bbbbbbbb-0000-4000-8000-000000000002', 'cccccccc-0000-4000-8000-000000000003', '{1}')$q$, 'err:42501');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);
select pg_temp.v('A sees own bug report', $q$select count(*) from public.bug_reports$q$, '1');
select pg_temp.t('A cannot insert a bug report directly', $q$insert into public.bug_reports (reporter_id, body) values ('aaaaaaaa-0000-4000-8000-000000000001', 'direct')$q$, 'err:42501');
select pg_temp.t('A cannot change a bug report', $q$update public.bug_reports set status = 'new'$q$, 'err:42501');
select pg_temp.t('A cannot insert a picture row', $q$insert into public.feedback_images (owner_id, path, mime, bytes, width, height) values ('aaaaaaaa-0000-4000-8000-000000000001', 'x', 'image/png', 1, 1, 1)$q$, 'err:42501');
select pg_temp.t('A cannot call create_feature_request', $q$select public.create_feature_request('aaaaaaaa-0000-4000-8000-000000000001', 'rls x')$q$, 'err:42501');
select pg_temp.t('A cannot call create_bug_report', $q$select public.create_bug_report('aaaaaaaa-0000-4000-8000-000000000001', 'rls x')$q$, 'err:42501');
select pg_temp.t('A cannot call set_bug_status', $q$select public.set_bug_status((select id from _new where k = 'bug'), 'new')$q$, 'err:42501');
select pg_temp.v('A sees no stored files', $q$select count(*) from storage.objects where bucket_id = 'feedback-images'$q$, '0');
select pg_temp.t('A cannot store a file directly', $q$insert into storage.objects (bucket_id, name) values ('feedback-images', 'rls/x.webp')$q$, 'err:42501');
select pg_temp.t('A chooses files', $q$insert into public.assignment_file_choices (user_id, assignment_id, module_ids) values ('aaaaaaaa-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000003', '{1,2}')$q$, 'ok:1');
select pg_temp.t('A changes the choice (upsert)', $q$insert into public.assignment_file_choices (user_id, assignment_id, module_ids) values ('aaaaaaaa-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000003', '{}') on conflict (user_id, assignment_id) do update set user_id = excluded.user_id, assignment_id = excluded.assignment_id, module_ids = excluded.module_ids$q$, 'ok:1');
select pg_temp.t('A cannot choose for B', $q$insert into public.assignment_file_choices (user_id, assignment_id) values ('bbbbbbbb-0000-4000-8000-000000000002', 'cccccccc-0000-4000-8000-000000000003')$q$, 'err:42501');
select pg_temp.t('A cannot write assignment files', $q$insert into public.assignment_files (user_id, assignment_id, feed_id, course_url) values ('aaaaaaaa-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000003', gen_random_uuid(), 'x')$q$, 'err:42501');
select pg_temp.t('A cannot change assignment files', $q$update public.assignment_files set course_url = 'x'$q$, 'err:42501');
select pg_temp.t('A cannot choose six files', $q$update public.assignment_file_choices set module_ids = '{1,2,3,4,5,6}'$q$, 'err:23514');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated","client_id":"99999999-0000-4000-8000-000000000009","session_id":"eeeeeeee-0000-4000-8000-000000000005"}', true);
select pg_temp.v('app sees no bug_reports', $q$select count(*) from public.bug_reports$q$, '0');
select pg_temp.v('app sees no feedback_images', $q$select count(*) from public.feedback_images$q$, '0');
select pg_temp.v('app sees no file choices', $q$select count(*) from public.assignment_file_choices$q$, '0');
select pg_temp.t('app cannot delete a bug report', $q$delete from public.bug_reports$q$, 'ok:0');
select pg_temp.v('app cannot open a request with pictures', $q$select count(*) from public.get_feature_request((select id from _new where k = 'request'))$q$, '0');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);
select pg_temp.t('A deletes own bug report', $q$delete from public.bug_reports$q$, 'ok:1');
reset role;
select pg_temp.v('its picture row stays, to be cleaned up', $q$select (bug_id is null and owner_id is not null)::text from public.feedback_images where id = '12121212-0000-4000-8000-000000000003'$q$, 'true');
delete from auth.users where id = 'bbbbbbbb-0000-4000-8000-000000000002';
select pg_temp.v('deleting an account keeps the picture row for cleanup', $q$select (owner_id is null)::text from public.feedback_images where id = '12121212-0000-4000-8000-000000000005'$q$, 'true');

select label, got, expected, got = expected as pass from _r order by pass, label;
rollback;
