-- SUMMARY: the two functions that read feature requests now also return the pictures' ids.
-- No data is changed. The live site ignores the extra column.
--
-- Bodies as in 20261226120000_feature_comments.sql plus `images`. A new return type needs a drop,
-- which also drops the grants (below).

drop function public.get_feature_requests(text, text, int, int);
drop function public.get_feature_request(uuid);

create function public.get_feature_requests(p_view text default 'all', p_sort text default 'top', p_limit int default 31, p_offset int default 0)
returns table (id uuid, title text, body text, status text, votes int, comments int, published_at timestamptz, mine boolean, voted boolean, images uuid[])
language sql stable security definer
set search_path = ''
as $$
  select r.id, r.title, r.body, r.status, r.votes, r.comments, r.published_at,
         r.author_id = (select auth.uid()),
         exists (select 1 from public.feature_votes v where v.request_id = r.id and v.user_id = (select auth.uid())),
         array(select i.id from public.feedback_images i where i.request_id = r.id order by i.position)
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
returns table (id uuid, title text, body text, status text, votes int, comments int, published_at timestamptz, mine boolean, voted boolean, images uuid[])
language sql stable security definer
set search_path = ''
as $$
  select r.id, r.title, r.body, r.status, r.votes, r.comments, r.published_at,
         r.author_id = (select auth.uid()),
         exists (select 1 from public.feature_votes v where v.request_id = r.id and v.user_id = (select auth.uid())),
         array(select i.id from public.feedback_images i where i.request_id = r.id order by i.position)
  from public.feature_requests r
  where (select auth.uid()) is not null
    and not (select private.is_app_token())
    and r.id = p_id
    and private.request_published(r.id)
$$;

revoke all on function
  public.get_feature_requests(text, text, int, int),
  public.get_feature_request(uuid)
from public, anon, authenticated;
grant execute on function
  public.get_feature_requests(text, text, int, int),
  public.get_feature_request(uuid)
to authenticated, service_role;

-- Undo: drop both, then run section 5 of 20261226120000_feature_comments.sql and its grants again.
