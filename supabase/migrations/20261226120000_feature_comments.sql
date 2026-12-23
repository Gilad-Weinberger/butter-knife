-- SUMMARY: adds comments on feature requests, a comment counter, and the functions that read them.
-- Rebuilds get_feature_requests() with one more column. No existing data is changed or removed.
--
-- Who can do what:
--   * A student writes and deletes their own comments, on published requests only.
--   * Others' comments are read only through get_feature_comments(): the writer's name, never their id.
--   * Deleting someone else's comment is service-only (server/services/admin-feedback.service.ts).
--   * Connected apps (ADR-0005) reach none of it.

-- 1. Table and counter column ---------------------------------------------------------
create table public.feature_comments (
  id         bigint generated always as identity primary key, -- also the reading order
  request_id uuid not null references public.feature_requests (id) on delete cascade,
  author_id  uuid not null references public.profiles (id) on delete cascade,
  body       text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index feature_comments_request_idx on public.feature_comments (request_id, id);
create index feature_comments_author_idx on public.feature_comments (author_id);

-- Kept by the feature_comments trigger.
alter table public.feature_requests add column comments int not null default 0 check (comments >= 0);

alter table public.feature_comments enable row level security;

-- 2. Helper for the policy ---------------------------------------------------------------
create function private.request_published(p_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.feature_requests r
    where r.id = p_id and r.status in ('open','planned','in_progress','done','declined')
  )
$$;
revoke all on function private.request_published(uuid) from public, anon;
grant execute on function private.request_published(uuid) to authenticated, service_role;

-- 3. Grants and policies -----------------------------------------------------------------
revoke all on public.feature_comments from anon, authenticated;
grant all on public.feature_comments to service_role;
-- No update: a comment stays as written or is deleted.
grant select, delete on public.feature_comments to authenticated;
grant insert (request_id, author_id, body) on public.feature_comments to authenticated;
create policy feature_comments_select_own on public.feature_comments for select to authenticated
  using (author_id = (select auth.uid()));
create policy feature_comments_insert_own on public.feature_comments for insert to authenticated
  with check (author_id = (select auth.uid()) and private.request_published(request_id));
create policy feature_comments_delete_own on public.feature_comments for delete to authenticated
  using (author_id = (select auth.uid()));
create policy app_none on public.feature_comments as restrictive for all to authenticated
  using (not (select private.is_app_token())) with check (not (select private.is_app_token()));

-- 4. Comment counter ------------------------------------------------------------------------
create function private.count_feature_comment()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    update public.feature_requests set comments = comments + 1 where id = new.request_id;
  else
    -- When the request itself is being deleted this matches no row.
    update public.feature_requests set comments = comments - 1 where id = old.request_id;
  end if;
  return null;
end;
$$;
revoke all on function private.count_feature_comment() from public, anon, authenticated;

create trigger feature_comments_count after insert or delete on public.feature_comments
  for each row execute function private.count_feature_comment();

-- 5. Reading ----------------------------------------------------------------------------------
-- The same feed plus `comments`. A new return type needs a drop, which also drops the grants (below).
drop function public.get_feature_requests(text, text, int, int);
create function public.get_feature_requests(p_view text default 'all', p_sort text default 'top', p_limit int default 31, p_offset int default 0)
returns table (id uuid, title text, body text, status text, votes int, comments int, published_at timestamptz, mine boolean, voted boolean)
language sql stable security definer
set search_path = ''
as $$
  select r.id, r.title, r.body, r.status, r.votes, r.comments, r.published_at,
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

-- One published request, without its author.
create function public.get_feature_request(p_id uuid)
returns table (id uuid, title text, body text, status text, votes int, comments int, published_at timestamptz, mine boolean, voted boolean)
language sql stable security definer
set search_path = ''
as $$
  select r.id, r.title, r.body, r.status, r.votes, r.comments, r.published_at,
         r.author_id = (select auth.uid()),
         exists (select 1 from public.feature_votes v where v.request_id = r.id and v.user_id = (select auth.uid()))
  from public.feature_requests r
  where (select auth.uid()) is not null
    and not (select private.is_app_token())
    and r.id = p_id
    and private.request_published(r.id)
$$;

-- Comments after p_after, oldest first, with the writer's name and not their id.
create function public.get_feature_comments(p_request_id uuid, p_after bigint default 0, p_limit int default 51)
returns table (id bigint, author_name text, body text, created_at timestamptz, mine boolean)
language sql stable security definer
set search_path = ''
as $$
  select c.id, p.display_name, c.body, c.created_at, c.author_id = (select auth.uid())
  from public.feature_comments c
  join public.profiles p on p.id = c.author_id
  where (select auth.uid()) is not null
    and not (select private.is_app_token())
    and c.request_id = p_request_id
    and c.id > p_after
    and (select private.request_published(p_request_id))
  order by c.id
  limit least(greatest(p_limit, 1), 51)
$$;

revoke all on function
  public.get_feature_requests(text, text, int, int),
  public.get_feature_request(uuid),
  public.get_feature_comments(uuid, bigint, int)
from public, anon, authenticated;
grant execute on function
  public.get_feature_requests(text, text, int, int),
  public.get_feature_request(uuid),
  public.get_feature_comments(uuid, bigint, int)
to authenticated, service_role;

-- Undo (deletes all comments):
--   drop function public.get_feature_comments(uuid, bigint, int), public.get_feature_request(uuid),
--     public.get_feature_requests(text, text, int, int);
--   drop table public.feature_comments;
--   drop function private.count_feature_comment(), private.request_published(uuid);
--   alter table public.feature_requests drop column comments;
--   then run section 5 of 20261225120000_feedback.sql and its grants for get_feature_requests again.
