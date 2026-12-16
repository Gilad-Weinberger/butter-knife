-- Cheesefork++ · community (M2 tables), notifications, and operational tables (PRD §11.2)

create table public.ratings (
  user_id       uuid not null references public.profiles (id) on delete cascade,
  assignment_id uuid not null references public.assignments (id) on delete cascade,
  difficulty    smallint check (difficulty between 1 and 5),
  hours         numeric(4,1) check (hours between 0.5 and 60),
  created_at    timestamptz not null default now(),
  primary key (user_id, assignment_id)
);
create index ratings_assignment_idx on public.ratings (assignment_id);

create table public.insights (
  id            uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.assignments (id) on delete cascade,
  author_id     uuid not null references public.profiles (id) on delete cascade,
  is_anonymous  boolean not null,
  anon_seed     text not null,
  tag           public.insight_tag not null,
  body          text not null check (char_length(body) between 1 and 1000),
  needs_review  boolean not null default false,
  hidden_at     timestamptz,
  hidden_reason text,
  up            int not null default 0,
  down          int not null default 0,
  created_at    timestamptz not null default now(),
  edited_at     timestamptz,
  deleted_at    timestamptz
);
create index insights_assignment_idx on public.insights (assignment_id, created_at desc);
create index insights_author_idx on public.insights (author_id);

create table public.insight_votes (
  insight_id uuid not null references public.insights (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  value      smallint not null check (value in (-1, 1)),
  primary key (insight_id, user_id)
);
create index insight_votes_user_idx on public.insight_votes (user_id);

create table public.reports (
  id          uuid primary key default gen_random_uuid(),
  insight_id  uuid not null references public.insights (id) on delete cascade,
  reporter_id uuid not null references public.profiles (id) on delete cascade,
  reason      text not null check (reason in ('solution','wrong','offensive','spam','other')),
  note        text check (char_length(note) <= 1000),
  status      text not null default 'open' check (status in ('open','resolved')),
  resolved_by uuid references public.profiles (id) on delete set null,
  resolved_at timestamptz,
  created_at  timestamptz not null default now(),
  unique (insight_id, reporter_id)
);
create index reports_reporter_idx on public.reports (reporter_id);
create index reports_resolved_by_idx on public.reports (resolved_by);

create table public.assignment_stats (
  assignment_id    uuid primary key references public.assignments (id) on delete cascade,
  raters           int,
  difficulty_mean  numeric(3,2),
  difficulty_hist  int[],
  hours_median     numeric(4,1),
  hours_p25        numeric(4,1),
  hours_p75        numeric(4,1),
  users_with_state int,
  started          int,
  submitted        int,
  stuck            int,
  refreshed_at     timestamptz not null default now()
);

create table public.notifications (
  id            bigint generated always as identity primary key,
  user_id       uuid not null references public.profiles (id) on delete cascade,
  kind          text not null,
  payload       jsonb not null,
  channel_state jsonb not null default '{}'::jsonb,
  created_at    timestamptz not null default now(),
  read_at       timestamptz
);
create index notifications_user_created_idx on public.notifications (user_id, created_at desc);

create table public.push_subscriptions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  endpoint   text not null unique,
  p256dh     text not null,
  auth       text not null,
  user_agent text,
  created_at timestamptz not null default now()
);
create index push_subscriptions_user_idx on public.push_subscriptions (user_id);

create table public.technion_otps (
  user_id    uuid primary key references public.profiles (id) on delete cascade,
  email      text not null,
  code_hash  text not null,
  attempts   smallint not null default 0,
  expires_at timestamptz not null
);

create table public.idempotency_keys (
  key         text not null,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  route       text not null,
  status_code int not null,
  response    jsonb not null,
  created_at  timestamptz not null default now(),
  primary key (user_id, key)
);

create table public.rate_limits (
  key          text primary key,
  window_start timestamptz not null,
  count        int not null default 0
);

create table public.ingest_runs (
  id             bigint generated always as identity primary key,
  started_at     timestamptz not null default now(),
  finished_at    timestamptz,
  feeds_claimed  int not null default 0,
  feeds_ok       int not null default 0,
  feeds_skipped  int not null default 0,
  feeds_failed   int not null default 0,
  items_upserted int not null default 0,
  errors         jsonb not null default '[]'::jsonb
);

create table public.audit_log (
  id          bigint generated always as identity primary key,
  actor_id    uuid,
  action      text not null,
  target_type text,
  target_id   text,
  reason      text,
  meta        jsonb,
  created_at  timestamptz not null default now()
);
create index audit_log_created_idx on public.audit_log (created_at desc);

create table public.app_config (
  key        text primary key,
  value      jsonb not null,
  updated_at timestamptz not null default now()
);

-- Deny-all until the rls migration adds policies (no window where the Data API can read these tables).
alter table public.ratings enable row level security;
alter table public.insights enable row level security;
alter table public.insight_votes enable row level security;
alter table public.reports enable row level security;
alter table public.assignment_stats enable row level security;
alter table public.notifications enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.technion_otps enable row level security;
alter table public.idempotency_keys enable row level security;
alter table public.rate_limits enable row level security;
alter table public.ingest_runs enable row level security;
alter table public.audit_log enable row level security;
alter table public.app_config enable row level security;
