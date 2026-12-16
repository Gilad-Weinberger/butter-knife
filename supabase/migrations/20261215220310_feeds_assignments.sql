-- Cheesefork++ · feeds and canonical assignments (PRD §11.2, corrections C5, C6)

-- Feed URLs and passwords live only in Vault. This row holds a pointer and a mask.
create table public.feeds (
  id                        uuid primary key default gen_random_uuid(),
  user_id                   uuid not null references public.profiles (id) on delete cascade,
  kind                      public.feed_kind not null,
  semester                  text references public.semesters (code) on update cascade,
  secret_id                 uuid not null,
  display_mask              text not null,
  host                      text not null,
  status                    public.feed_status not null default 'ok',
  last_ok_at                timestamptz,
  last_polled_at            timestamptz,
  last_error_at             timestamptz,
  last_error_class          text check (last_error_class in ('auth','network','upstream','parse','host_drift')),
  consecutive_auth_failures int not null default 0,
  consecutive_failures      int not null default 0,
  last_hash                 text,
  etag                      text,
  last_modified             text,
  next_poll_at              timestamptz not null default now(),
  lease_until               timestamptz,
  created_at                timestamptz not null default now()
);
create index feeds_user_id_idx on public.feeds (user_id);
create index feeds_semester_idx on public.feeds (semester);
create index feeds_due_idx on public.feeds (next_poll_at) where status in ('ok','degraded');

-- Canonical assignments, shared by everyone enrolled in the course.
create table public.assignments (
  id               uuid primary key default gen_random_uuid(),
  semester         text not null references public.semesters (code) on update cascade,
  course_id        uuid not null references public.courses (id),
  source           public.assignment_source not null,
  external_id      text,
  title            text not null,
  description_html text,
  description_hash text,
  url              text,
  opens_at         timestamptz,
  due_at           timestamptz not null,
  due_changed_at   timestamptz,
  first_seen_at    timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  removed_at       timestamptz,
  unique (semester, course_id, source, external_id)
);
-- Not partial, so it also serves as the index for the course_id foreign key.
create index assignments_course_due_idx on public.assignments (course_id, due_at);
create index assignments_semester_idx on public.assignments (semester);

create table public.assignment_versions (
  id             bigint generated always as identity primary key,
  assignment_id  uuid not null references public.assignments (id) on delete cascade,
  field          text not null,
  old_value      text,
  new_value      text,
  detected_at    timestamptz not null default now(),
  source_feed_id uuid references public.feeds (id) on delete set null
);
create index assignment_versions_assignment_idx on public.assignment_versions (assignment_id, detected_at desc);
create index assignment_versions_feed_idx on public.assignment_versions (source_feed_id);

-- Personal due dates (extensions, overrides). The canonical row keeps the course-wide date.
create table public.user_assignment_overrides (
  user_id       uuid not null references public.profiles (id) on delete cascade,
  assignment_id uuid not null references public.assignments (id) on delete cascade,
  due_at        timestamptz not null,
  origin        text not null check (origin in ('feed','manual','miluim')),
  created_at    timestamptz not null default now(),
  primary key (user_id, assignment_id)
);
create index user_assignment_overrides_assignment_idx on public.user_assignment_overrides (assignment_id);

-- C5: what each feed last said about each assignment. The canonical due date is
-- the most common value among healthy feeds, so one student's extension can't
-- move everyone's deadline, and removal needs every healthy feed to agree.
create table public.feed_observations (
  feed_id       uuid not null references public.feeds (id) on delete cascade,
  assignment_id uuid not null references public.assignments (id) on delete cascade,
  due_at        timestamptz not null,
  opens_at      timestamptz,
  seen_at       timestamptz not null default now(),
  missed_polls  smallint not null default 0,
  primary key (feed_id, assignment_id)
);
create index feed_observations_assignment_idx on public.feed_observations (assignment_id);

-- Deny-all until the rls migration adds policies (no window where the Data API can read these tables).
alter table public.feeds enable row level security;
alter table public.assignments enable row level security;
alter table public.assignment_versions enable row level security;
alter table public.user_assignment_overrides enable row level security;
alter table public.feed_observations enable row level security;
