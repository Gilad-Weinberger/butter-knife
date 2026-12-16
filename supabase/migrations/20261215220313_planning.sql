-- Cheesefork++ · personal tasks, partners, working state, work blocks, calendar layers (PRD §11.2)

create table public.custom_tasks (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references public.profiles (id) on delete cascade,
  course_id      uuid references public.courses (id) on delete set null,
  title          text not null check (char_length(title) between 1 and 200),
  due_at         timestamptz,
  estimate_hours numeric(4,1) check (estimate_hours between 0.5 and 100),
  created_at     timestamptz not null default now(),
  deleted_at     timestamptz
);
create index custom_tasks_user_idx on public.custom_tasks (user_id);
create index custom_tasks_course_idx on public.custom_tasks (course_id);

-- Partners (M2 features; tables ship now so no schema rework is needed later)
create table public.partner_groups (
  id            uuid primary key default gen_random_uuid(),
  scope         text not null check (scope in ('assignment','course')),
  assignment_id uuid references public.assignments (id) on delete cascade,
  course_id     uuid references public.courses (id) on delete cascade,
  created_by    uuid not null references public.profiles (id) on delete cascade,
  created_at    timestamptz not null default now(),
  check ((scope = 'assignment' and assignment_id is not null) or (scope = 'course' and course_id is not null))
);
create index partner_groups_assignment_idx on public.partner_groups (assignment_id);
create index partner_groups_course_idx on public.partner_groups (course_id);
create index partner_groups_created_by_idx on public.partner_groups (created_by);

create table public.partner_members (
  group_id  uuid not null references public.partner_groups (id) on delete cascade,
  user_id   uuid not null references public.profiles (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index partner_members_user_idx on public.partner_members (user_id);

create table public.partner_invites (
  id            uuid primary key default gen_random_uuid(),
  token_hash    text not null unique,
  inviter_id    uuid not null references public.profiles (id) on delete cascade,
  group_id      uuid references public.partner_groups (id) on delete cascade,
  assignment_id uuid references public.assignments (id) on delete cascade,
  course_id     uuid references public.courses (id) on delete cascade,
  email         text,
  expires_at    timestamptz not null,
  used_at       timestamptz,
  created_at    timestamptz not null default now()
);
create index partner_invites_inviter_idx on public.partner_invites (inviter_id);
create index partner_invites_group_idx on public.partner_invites (group_id);
create index partner_invites_assignment_idx on public.partner_invites (assignment_id);
create index partner_invites_course_idx on public.partner_invites (course_id);

-- Per-user (or per-group) working state. A missing row means "not started, version 0".
create table public.assignment_states (
  id              uuid primary key default gen_random_uuid(),
  assignment_id   uuid references public.assignments (id) on delete cascade,
  task_id         uuid references public.custom_tasks (id) on delete cascade,
  owner_user_id   uuid references public.profiles (id) on delete cascade,
  owner_group_id  uuid references public.partner_groups (id) on delete cascade,
  status          public.assignment_status not null default 'not_started',
  status_source   text not null default 'manual' check (status_source in ('manual','auto_grpp','auto_extension')),
  manual_override boolean not null default false,
  progress        smallint not null default 0 check (progress between 0 and 100),
  notes           jsonb,
  notes_version   int not null default 0,
  version         int not null default 1,
  updated_by      uuid references public.profiles (id) on delete set null,
  updated_at      timestamptz not null default now(),
  archived_at     timestamptz,
  check (num_nonnulls(assignment_id, task_id) = 1),
  check (num_nonnulls(owner_user_id, owner_group_id) = 1),
  check (notes is null or pg_column_size(notes) <= 204800)
);
create unique index assignment_states_user_uq on public.assignment_states (assignment_id, owner_user_id)
  where owner_user_id is not null and assignment_id is not null and archived_at is null;
create unique index assignment_states_group_uq on public.assignment_states (assignment_id, owner_group_id)
  where owner_group_id is not null and archived_at is null;
create unique index assignment_states_task_uq on public.assignment_states (task_id)
  where task_id is not null and archived_at is null;
create index assignment_states_owner_user_idx on public.assignment_states (owner_user_id);
create index assignment_states_owner_group_idx on public.assignment_states (owner_group_id);
create index assignment_states_task_idx on public.assignment_states (task_id);
create index assignment_states_assignment_idx on public.assignment_states (assignment_id);
create index assignment_states_updated_by_idx on public.assignment_states (updated_by);

create table public.personal_estimates (
  user_id       uuid not null references public.profiles (id) on delete cascade,
  assignment_id uuid not null references public.assignments (id) on delete cascade,
  hours         numeric(4,1) not null check (hours between 0.5 and 100),
  updated_at    timestamptz not null default now(),
  primary key (user_id, assignment_id)
);
create index personal_estimates_assignment_idx on public.personal_estimates (assignment_id);

create table public.work_blocks (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles (id) on delete cascade,
  assignment_id uuid references public.assignments (id) on delete cascade,
  task_id       uuid references public.custom_tasks (id) on delete cascade,
  starts_at     timestamptz not null,
  ends_at       timestamptz not null,
  note          text check (char_length(note) <= 500),
  done          boolean not null default false,
  gcal_event_id text,
  sync_state    text not null default 'pending' check (sync_state in ('pending','synced','error','deleted_remote')),
  created_at    timestamptz not null default now(),
  check (ends_at > starts_at and ends_at - starts_at <= interval '8 hours'),
  check (num_nonnulls(assignment_id, task_id) = 1)
);
create index work_blocks_user_starts_idx on public.work_blocks (user_id, starts_at);
create index work_blocks_assignment_idx on public.work_blocks (assignment_id);
create index work_blocks_task_idx on public.work_blocks (task_id);

-- Lessons and exams (CheeseFork), course events (Moodle), external ICS events. Per user.
create table public.calendar_events (
  id        uuid primary key default gen_random_uuid(),
  user_id   uuid not null references public.profiles (id) on delete cascade,
  feed_id   uuid references public.feeds (id) on delete cascade,
  course_id uuid references public.courses (id) on delete set null,
  kind      text not null check (kind in ('lesson','exam','course_event','external')),
  uid       text not null,
  title     text not null,
  location  text,
  starts_at timestamptz not null,
  ends_at   timestamptz not null,
  all_day   boolean not null default false,
  meta      jsonb not null default '{}'::jsonb,
  unique (feed_id, uid, starts_at),
  check (ends_at >= starts_at)
);
create index calendar_events_user_starts_idx on public.calendar_events (user_id, starts_at);
create index calendar_events_course_idx on public.calendar_events (course_id);

create table public.google_integrations (
  user_id              uuid primary key references public.profiles (id) on delete cascade,
  google_sub           text not null,
  refresh_secret_id    uuid not null,
  write_calendar_id    text,
  overlay_calendar_ids text[] not null default '{}',
  sync_tokens          jsonb not null default '{}'::jsonb,
  channels             jsonb not null default '{}'::jsonb,
  status               text not null default 'ok',
  connected_at         timestamptz not null default now()
);

create table public.ics_out_tokens (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.profiles (id) on delete cascade,
  token_hash      text not null unique,
  include_lessons boolean not null default false,
  created_at      timestamptz not null default now(),
  revoked_at      timestamptz
);
create index ics_out_tokens_user_idx on public.ics_out_tokens (user_id);

-- Deny-all until the rls migration adds policies (no window where the Data API can read these tables).
alter table public.custom_tasks enable row level security;
alter table public.partner_groups enable row level security;
alter table public.partner_members enable row level security;
alter table public.partner_invites enable row level security;
alter table public.assignment_states enable row level security;
alter table public.personal_estimates enable row level security;
alter table public.work_blocks enable row level security;
alter table public.calendar_events enable row level security;
alter table public.google_integrations enable row level security;
alter table public.ics_out_tokens enable row level security;
