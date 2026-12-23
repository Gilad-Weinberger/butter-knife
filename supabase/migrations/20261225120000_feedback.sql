-- SUMMARY: adds the feedback page's tables (feature requests, votes, our questions, answers) and the
-- functions behind them, and marks notifications older than a week as read. Nothing existing is removed.
--
-- Who can do what:
--   * A student writes requests, votes, and answers our open questions, on their own rows only.
--   * Other students' requests are read only through get_feature_requests(), which never returns the author.
--   * Approving, statuses and questions are service-only (server/services/admin-feedback.service.ts).
--   * Connected apps (ADR-0005) reach none of it.

-- 1. Tables ------------------------------------------------------------------------
create table public.feature_requests (
  id                uuid primary key default gen_random_uuid(),
  author_id         uuid not null references public.profiles (id) on delete cascade,
  title             text not null check (char_length(title) between 3 and 120),
  body              text check (char_length(body) between 1 and 2000),
  -- pending: waiting for approval. hidden: not published. Both are seen by the writer only.
  status            text not null default 'pending'
                    check (status in ('pending','open','planned','in_progress','done','declined','hidden')),
  votes             int not null default 0 check (votes >= 0), -- kept by the feature_votes trigger
  created_at        timestamptz not null default now(),
  published_at      timestamptz,
  status_changed_at timestamptz
);
create index feature_requests_author_idx on public.feature_requests (author_id);
create index feature_requests_top_idx on public.feature_requests (status, votes desc, published_at desc);
create index feature_requests_new_idx on public.feature_requests (status, published_at desc);

create table public.feature_votes (
  request_id uuid not null references public.feature_requests (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (request_id, user_id) -- one vote per student
);
create index feature_votes_user_idx on public.feature_votes (user_id);

create table public.feedback_questions (
  id         uuid primary key default gen_random_uuid(),
  kind       text not null check (kind in ('single','multiple','text')),
  prompt_he  text not null check (char_length(prompt_he) between 3 and 300),
  prompt_en  text check (char_length(prompt_en) between 3 and 300),
  options    jsonb not null default '[]'::jsonb, -- [{"id":"o1","he":"…","en":"…"|null}]
  status     text not null default 'draft' check (status in ('draft','open','closed')),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  opened_at  timestamptz,
  closed_at  timestamptz,
  constraint feedback_questions_options_check check (
    case
      when jsonb_typeof(options) <> 'array' then false
      when kind = 'text' then jsonb_array_length(options) = 0
      else jsonb_array_length(options) between 2 and 8
    end
  )
);
create index feedback_questions_created_by_idx on public.feedback_questions (created_by);
create index feedback_questions_open_idx on public.feedback_questions (opened_at) where status = 'open';

create table public.feedback_answers (
  question_id uuid not null references public.feedback_questions (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  option_ids  text[] not null default '{}' check (cardinality(option_ids) <= 8),
  body        text check (char_length(body) between 1 and 2000),
  skipped     boolean not null default false,
  created_at  timestamptz not null default now(),
  primary key (question_id, user_id), -- one answer per student
  constraint feedback_answers_content_check check (
    case
      when skipped then cardinality(option_ids) = 0 and body is null
      else (cardinality(option_ids) > 0) <> (body is not null)
    end
  )
);
create index feedback_answers_user_idx on public.feedback_answers (user_id);

alter table public.feature_requests   enable row level security;
alter table public.feature_votes      enable row level security;
alter table public.feedback_questions enable row level security;
alter table public.feedback_answers   enable row level security;

-- 2. Helpers for the policies ---------------------------------------------------------
create function private.request_votable(p_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.feature_requests r
    where r.id = p_id and r.status in ('open','planned','in_progress')
  )
$$;

create function private.question_open(p_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.feedback_questions q where q.id = p_id and q.status = 'open')
$$;

revoke all on function private.request_votable(uuid), private.question_open(uuid) from public, anon;
grant execute on function private.request_votable(uuid), private.question_open(uuid) to authenticated, service_role;

-- 3. Grants and policies -----------------------------------------------------------------
grant all on public.feature_requests, public.feature_votes, public.feedback_questions, public.feedback_answers to service_role;

-- No update, and no insert on status or votes: a student can't approve or promote a request.
grant select, delete on public.feature_requests to authenticated;
grant insert (author_id, title, body) on public.feature_requests to authenticated;
create policy feature_requests_select_own on public.feature_requests for select to authenticated
  using (author_id = (select auth.uid()));
create policy feature_requests_insert_own on public.feature_requests for insert to authenticated
  with check (author_id = (select auth.uid()));
create policy feature_requests_delete_own on public.feature_requests for delete to authenticated
  using (author_id = (select auth.uid()));

grant select, delete on public.feature_votes to authenticated;
grant insert (request_id, user_id) on public.feature_votes to authenticated;
create policy feature_votes_select_own on public.feature_votes for select to authenticated
  using (user_id = (select auth.uid()));
create policy feature_votes_insert_own on public.feature_votes for insert to authenticated
  with check (user_id = (select auth.uid()) and private.request_votable(request_id));
create policy feature_votes_delete_own on public.feature_votes for delete to authenticated
  using (user_id = (select auth.uid()));

grant select on public.feedback_questions to authenticated;
create policy feedback_questions_select_open on public.feedback_questions for select to authenticated
  using (status = 'open');

grant select on public.feedback_answers to authenticated;
grant insert (question_id, user_id, option_ids, body, skipped) on public.feedback_answers to authenticated;
create policy feedback_answers_select_own on public.feedback_answers for select to authenticated
  using (user_id = (select auth.uid()));
create policy feedback_answers_insert_own on public.feedback_answers for insert to authenticated
  with check (user_id = (select auth.uid()) and private.question_open(question_id));

-- Connected apps: nothing here is for them.
do $$
declare t text;
begin
  foreach t in array array['feature_requests', 'feature_votes', 'feedback_questions', 'feedback_answers'] loop
    execute format('create policy app_none on public.%I as restrictive for all to authenticated using (not (select private.is_app_token())) with check (not (select private.is_app_token()))', t);
  end loop;
end $$;

-- 4. Vote counter ----------------------------------------------------------------------------
create function private.count_feature_vote()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    update public.feature_requests set votes = votes + 1 where id = new.request_id;
  else
    -- When the request itself is being deleted this matches no row.
    update public.feature_requests set votes = votes - 1 where id = old.request_id;
  end if;
  return null;
end;
$$;
revoke all on function private.count_feature_vote() from public, anon, authenticated;

create trigger feature_votes_count after insert or delete on public.feature_votes
  for each row execute function private.count_feature_vote();

-- 5. The feed: everything published, without its author -----------------------------------------
create function public.get_feature_requests(p_view text default 'all', p_sort text default 'top', p_limit int default 31, p_offset int default 0)
returns table (id uuid, title text, body text, status text, votes int, published_at timestamptz, mine boolean, voted boolean)
language sql stable security definer
set search_path = ''
as $$
  select r.id, r.title, r.body, r.status, r.votes, r.published_at,
         r.author_id = (select auth.uid()),
         exists (select 1 from public.feature_votes v where v.request_id = r.id and v.user_id = (select auth.uid()))
  from public.feature_requests r
  where (select auth.uid()) is not null
    and not (select private.is_app_token())
    and r.status = any (case p_view
      when 'all'      then array['open','planned','in_progress']
      when 'planned'  then array['planned','in_progress']
      when 'done'     then array['done']
      when 'declined' then array['declined']
      else array[]::text[]
    end)
  order by case when p_sort = 'top' then r.votes end desc nulls last, r.published_at desc, r.id
  limit least(greatest(p_limit, 1), 51)
  offset greatest(p_offset, 0)
$$;

-- 6. Admin actions (service only) ------------------------------------------------------------------
-- Changes a request's status and tells its writer. false: no such request.
create function public.set_feature_request_status(p_id uuid, p_status text)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  v_author uuid;
  v_old    text;
begin
  if p_status is null or p_status = 'pending' then
    raise exception 'a request cannot go back to pending' using errcode = '23514';
  end if;
  select author_id, status into v_author, v_old from public.feature_requests where id = p_id for update;
  if not found then return false; end if;
  if v_old = p_status then return true; end if;

  update public.feature_requests
  set status = p_status,
      status_changed_at = now(),
      published_at = case when p_status = 'hidden' then published_at else coalesce(published_at, now()) end
  where id = p_id;

  if p_status <> 'hidden' then
    insert into public.notifications (user_id, kind, payload)
    values (v_author, 'request_status', jsonb_build_object('requestId', p_id, 'status', p_status));
  end if;
  return true;
end;
$$;

-- Opens a draft and notifies every student, once. false: it wasn't a draft.
create function public.open_feedback_question(p_id uuid)
returns boolean
language plpgsql
set search_path = ''
as $$
begin
  update public.feedback_questions set status = 'open', opened_at = now() where id = p_id and status = 'draft';
  if not found then return false; end if;
  insert into public.notifications (user_id, kind, payload)
  select p.id, 'question', jsonb_build_object('questionId', p_id)
  from public.profiles p
  where p.deleted_at is null;
  return true;
end;
$$;

-- Counts per option and the newest text answers. No student ids.
create function public.feedback_question_results(p_id uuid)
returns jsonb
language sql stable
set search_path = ''
as $$
  select jsonb_build_object(
    'answered', (select count(*) from public.feedback_answers a where a.question_id = p_id and not a.skipped),
    'skipped',  (select count(*) from public.feedback_answers a where a.question_id = p_id and a.skipped),
    'counts',   coalesce((
      select jsonb_object_agg(c.option_id, c.n)
      from (
        select o.option_id, count(distinct a.user_id) as n
        from public.feedback_answers a cross join lateral unnest(a.option_ids) as o(option_id)
        where a.question_id = p_id
        group by o.option_id
      ) c
    ), '{}'::jsonb),
    'texts',    coalesce((
      select jsonb_agg(jsonb_build_object('text', x.body, 'createdAt', x.created_at) order by x.created_at desc)
      from (
        select a.body, a.created_at from public.feedback_answers a
        where a.question_id = p_id and a.body is not null
        order by a.created_at desc limit 200
      ) x
    ), '[]'::jsonb)
  )
$$;

revoke all on function
  public.get_feature_requests(text, text, int, int),
  public.set_feature_request_status(uuid, text),
  public.open_feedback_question(uuid),
  public.feedback_question_results(uuid)
from public, anon, authenticated;
grant execute on function public.get_feature_requests(text, text, int, int) to authenticated, service_role;
grant execute on function
  public.set_feature_request_status(uuid, text),
  public.open_feedback_question(uuid),
  public.feedback_question_results(uuid)
to service_role;

-- 7. The bell is new: don't greet students with a pile of old news ----------------------------------
update public.notifications set read_at = now() where read_at is null and created_at < now() - interval '7 days';

-- Undo (deletes all feedback):
--   drop function public.get_feature_requests(text, text, int, int), public.set_feature_request_status(uuid, text),
--     public.open_feedback_question(uuid), public.feedback_question_results(uuid);
--   drop table public.feedback_answers, public.feedback_questions, public.feature_votes, public.feature_requests;
--   drop function private.count_feature_vote(), private.request_votable(uuid), private.question_open(uuid);
--   delete from public.notifications where kind in ('request_status', 'question');
