-- Cheesefork++ · core: enums, identity, catalog (PRD §11.2, corrections C1, C8)
-- Requires: pg_trgm (installed in the "extensions" schema).

create schema if not exists private;
revoke all on schema private from public;

create type public.assignment_status as enum ('not_started','stuck','in_progress','final_touches','submitted');
create type public.feed_kind         as enum ('moodle','grpp','cheesefork','ics','extension');
create type public.feed_status       as enum ('ok','degraded','broken','expired','disabled');
create type public.assignment_source as enum ('moodle','grpp','webwork','manual');
create type public.insight_tag       as enum ('tip','pitfall','resource','clarification','errata');
create type public.user_role         as enum ('user','verified','moderator','admin');

-- Semesters use CheeseFork codes: YYYY + 01 winter / 02 spring / 03 summer,
-- where YYYY is the start of the academic year (202601 = winter 2026-27).
create table public.semesters (
  code            text primary key check (code ~ '^\d{4}0[1-3]$'),
  name_he         text not null,
  name_en         text not null,
  starts_on       date not null,
  ends_on         date not null,
  moodle_host     text not null check (moodle_host ~ '^moodle\d{2}\.technion\.ac\.il$'),
  catalog_version text,
  updated_at      timestamptz not null default now(),
  check (ends_on > starts_on)
);

create table public.profiles (
  id                   uuid primary key references auth.users (id) on delete cascade,
  display_name         text not null check (char_length(display_name) between 1 and 120),
  avatar_url           text,
  locale               text not null default 'he' check (locale in ('he','en')),
  grammatical_gender   text check (grammatical_gender in ('m','f','plural')),
  theme                text not null default 'system' check (theme in ('light','dark','system')),
  role                 public.user_role not null default 'user',
  technion_email       text unique,
  technion_verified_at timestamptz,
  current_semester     text references public.semesters (code) on update cascade on delete set null,
  prefs                jsonb not null default '{}'::jsonb,
  integrity_ack_at     timestamptz,
  onboarded_at         timestamptz,
  created_at           timestamptz not null default now(),
  deleted_at           timestamptz
);
create index profiles_current_semester_idx on public.profiles (current_semester);

create table public.courses (
  id          uuid primary key default gen_random_uuid(),
  semester    text not null references public.semesters (code) on update cascade,
  number      text not null check (number ~ '^\d{6}$'),
  sap_number  text check (sap_number ~ '^\d{8}$'),
  name_he     text not null,
  name_en     text,
  faculty     text,
  credits     numeric(3,1),
  color_index smallint not null check (color_index between 0 and 11),
  origin      text not null default 'catalog' check (origin in ('catalog','feed')),
  updated_at  timestamptz not null default now(),
  unique (semester, number)
);
create index courses_name_he_trgm_idx on public.courses using gin (name_he extensions.gin_trgm_ops);
create index courses_name_en_trgm_idx on public.courses using gin (name_en extensions.gin_trgm_ops);

-- Deterministic default palette slot: one source of truth, used by the catalog
-- importer and by stub courses created during ingestion.
create function private.course_color_index(p_number text)
returns smallint
language sql
immutable
set search_path = ''
as $$
  select (((hashtextextended(p_number, 0) % 12) + 12) % 12)::smallint
$$;

create function private.courses_set_color()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.color_index is null then
    new.color_index := private.course_color_index(new.number);
  end if;
  new.updated_at := now();
  return new;
end;
$$;

create trigger courses_set_color
before insert or update on public.courses
for each row execute function private.courses_set_color();

create table public.enrollments (
  user_id        uuid not null references public.profiles (id) on delete cascade,
  course_id      uuid not null references public.courses (id) on delete cascade,
  source         text not null check (source in ('moodle','cheesefork','grpp','manual')),
  color_override smallint check (color_override between 0 and 11),
  hidden         boolean not null default false,
  created_at     timestamptz not null default now(),
  primary key (user_id, course_id)
);
create index enrollments_course_id_idx on public.enrollments (course_id);

-- Deny-all until the rls migration adds policies (no window where the Data API can read these tables).
alter table public.semesters enable row level security;
alter table public.profiles enable row level security;
alter table public.courses enable row level security;
alter table public.enrollments enable row level security;
