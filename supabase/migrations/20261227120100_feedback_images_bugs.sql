-- SUMMARY: adds bug reports and pictures: two tables, a private place for the picture files, and the
-- functions that save them. No existing data is changed or removed.
--
-- Who can do what:
--   * A student reads their own bug reports and pictures, and deletes their own bug reports.
--   * Saving goes through service-only functions, so a picture is always attached to the student's own text.
--   * The files are reached only by our server (server/services/admin-images.service.ts): the bucket
--     is private and has no policies.
--   * Connected apps (ADR-0005) reach none of it.

-- 1. Tables ------------------------------------------------------------------------
create table public.bug_reports (
  id                uuid primary key default gen_random_uuid(),
  reporter_id       uuid not null references public.profiles (id) on delete cascade,
  body              text not null check (char_length(body) between 3 and 2000),
  page              text check (char_length(page) between 1 and 200),    -- the path only, without ids
  browser           text check (char_length(browser) between 1 and 300),
  status            text not null default 'new' check (status in ('new','in_progress','fixed','closed')),
  created_at        timestamptz not null default now(),
  status_changed_at timestamptz
);
create index bug_reports_reporter_idx on public.bug_reports (reporter_id, created_at desc);
create index bug_reports_status_idx on public.bug_reports (status, created_at desc);

-- One row per stored file. The links are "set null", not "cascade": the row must outlive its
-- request, bug or student until the file itself is deleted.
create table public.feedback_images (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid references public.profiles (id) on delete set null,
  request_id uuid references public.feature_requests (id) on delete set null,
  bug_id     uuid references public.bug_reports (id) on delete set null,
  path       text not null unique check (char_length(path) between 1 and 200),
  mime       text not null check (mime in ('image/webp','image/jpeg','image/png')),
  bytes      int not null check (bytes between 1 and 3145728),
  width      int not null check (width between 1 and 4096),
  height     int not null check (height between 1 and 4096),
  position   smallint not null default 0 check (position between 0 and 2),
  created_at timestamptz not null default now(),
  constraint feedback_images_one_target check (request_id is null or bug_id is null)
);
create index feedback_images_owner_idx on public.feedback_images (owner_id);
create index feedback_images_request_idx on public.feedback_images (request_id, position);
create index feedback_images_bug_idx on public.feedback_images (bug_id, position);
create index feedback_images_loose_idx on public.feedback_images (created_at) where request_id is null and bug_id is null;

alter table public.bug_reports     enable row level security;
alter table public.feedback_images enable row level security;

-- 2. Grants and policies ----------------------------------------------------------------
revoke all on public.bug_reports, public.feedback_images from anon, authenticated;
grant all on public.bug_reports, public.feedback_images to service_role;

grant select, delete on public.bug_reports to authenticated;
create policy bug_reports_select_own on public.bug_reports for select to authenticated
  using (reporter_id = (select auth.uid()));
create policy bug_reports_delete_own on public.bug_reports for delete to authenticated
  using (reporter_id = (select auth.uid()));

grant select on public.feedback_images to authenticated;
create policy feedback_images_select_own on public.feedback_images for select to authenticated
  using (owner_id = (select auth.uid()));

create policy app_none on public.bug_reports as restrictive for all to authenticated
  using (not (select private.is_app_token())) with check (not (select private.is_app_token()));
create policy app_none on public.feedback_images as restrictive for all to authenticated
  using (not (select private.is_app_token())) with check (not (select private.is_app_token()));

-- 3. The private place for the files -------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('feedback-images', 'feedback-images', false, 3145728, array['image/webp','image/jpeg','image/png']);

-- 4. Saving (service only) --------------------------------------------------------------------
-- Attaches the pictures in the given order. Fails unless every one is the student's own and still free.
create function private.attach_feedback_images(p_owner uuid, p_images uuid[], p_request uuid, p_bug uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_count int := coalesce(cardinality(p_images), 0);
  v_done  int;
begin
  if v_count = 0 then return; end if;
  if v_count > 3 then
    raise exception 'too many pictures' using errcode = '23514';
  end if;
  update public.feedback_images i
  set request_id = p_request, bug_id = p_bug, position = x.ord - 1
  from unnest(p_images) with ordinality as x(id, ord)
  where i.id = x.id and i.owner_id = p_owner and i.request_id is null and i.bug_id is null;
  get diagnostics v_done = row_count;
  if v_done <> v_count then
    raise exception 'a picture is missing or already used' using errcode = '23514';
  end if;
end;
$$;

create function public.create_feature_request(p_author uuid, p_title text, p_body text default null, p_images uuid[] default '{}')
returns uuid
language plpgsql
set search_path = ''
as $$
declare v_id uuid;
begin
  insert into public.feature_requests (author_id, title, body) values (p_author, p_title, p_body) returning id into v_id;
  perform private.attach_feedback_images(p_author, p_images, v_id, null);
  return v_id;
end;
$$;

create function public.create_bug_report(p_reporter uuid, p_body text, p_page text default null, p_browser text default null, p_images uuid[] default '{}')
returns uuid
language plpgsql
set search_path = ''
as $$
declare v_id uuid;
begin
  insert into public.bug_reports (reporter_id, body, page, browser) values (p_reporter, p_body, p_page, p_browser) returning id into v_id;
  perform private.attach_feedback_images(p_reporter, p_images, null, v_id);
  return v_id;
end;
$$;

-- Sets a status and tells the student. false: no such report. The same status again tells nobody.
create function public.set_bug_status(p_id uuid, p_status text)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  v_reporter uuid;
  v_old      text;
begin
  select reporter_id, status into v_reporter, v_old from public.bug_reports where id = p_id for update;
  if not found then return false; end if;
  if v_old = p_status then return true; end if;
  update public.bug_reports set status = p_status, status_changed_at = now() where id = p_id;
  insert into public.notifications (user_id, kind, payload)
  values (v_reporter, 'bug_status', jsonb_build_object('bugId', p_id, 'status', p_status));
  return true;
end;
$$;

revoke all on function
  private.attach_feedback_images(uuid, uuid[], uuid, uuid),
  public.create_feature_request(uuid, text, text, uuid[]),
  public.create_bug_report(uuid, text, text, text, uuid[]),
  public.set_bug_status(uuid, text)
from public, anon, authenticated;
grant execute on function
  private.attach_feedback_images(uuid, uuid[], uuid, uuid),
  public.create_feature_request(uuid, text, text, uuid[]),
  public.create_bug_report(uuid, text, text, text, uuid[]),
  public.set_bug_status(uuid, text)
to service_role;

-- Undo (deletes all bug reports and pictures; empty the bucket first):
--   drop function public.create_feature_request(uuid, text, text, uuid[]), public.create_bug_report(uuid, text, text, text, uuid[]),
--     public.set_bug_status(uuid, text), private.attach_feedback_images(uuid, uuid[], uuid, uuid);
--   drop table public.feedback_images, public.bug_reports;
--   delete from public.notifications where kind = 'bug_status';
--   then delete the bucket "feedback-images" in the Supabase dashboard.
