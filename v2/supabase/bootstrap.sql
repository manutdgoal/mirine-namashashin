-- Mirine V2 only. Run once on a fresh project instead of migrations 0001 + 0002.
begin;
-- Mirine Archive V2 initial schema
-- Apply only to a NEW Supabase project. Never run against the legacy service.
create extension if not exists pgcrypto;

create type public.app_role as enum ('member', 'reviewer', 'admin');
create type public.publication_status as enum ('draft', 'pending', 'published', 'rejected', 'archived');
create type public.submission_status as enum ('pending', 'approved', 'rejected', 'needs_changes');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique check (username is null or char_length(username) between 2 and 32),
  display_name text not null default 'Nogizaka Fan' check (char_length(display_name) between 1 and 60),
  avatar_path text,
  bio text not null default '' check (char_length(bio) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.user_roles (
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.app_role not null default 'member',
  granted_at timestamptz not null default now(),
  granted_by uuid references auth.users(id) on delete set null,
  primary key (user_id, role)
);

create table public.members (
  id text primary key,
  name_ja text not null,
  name_zh text,
  generation smallint,
  sort_order integer not null default 0,
  theme_color text,
  avatar_path text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.photo_series (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  category text,
  release_date date,
  source_url text,
  status public.publication_status not null default 'draft',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.photos (
  id uuid primary key default gen_random_uuid(),
  member_id text not null references public.members(id),
  series_id uuid references public.photo_series(id) on delete set null,
  catalog_code text unique,
  title text,
  source_url text,
  status public.publication_status not null default 'draft',
  captured_at date,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.photo_assets (
  id uuid primary key default gen_random_uuid(),
  photo_id uuid not null references public.photos(id) on delete cascade,
  variant text not null check (variant in ('original', 'thumbnail', 'preview')),
  storage_bucket text not null default 'photo-assets',
  object_path text not null unique,
  mime_type text not null,
  byte_size bigint check (byte_size is null or byte_size >= 0),
  width integer check (width is null or width > 0),
  height integer check (height is null or height > 0),
  sha256 text,
  created_at timestamptz not null default now(),
  unique (photo_id, variant)
);

create table public.favorites (
  user_id uuid not null references auth.users(id) on delete cascade,
  photo_id uuid not null references public.photos(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, photo_id)
);

create table public.owned_photos (
  user_id uuid not null references auth.users(id) on delete cascade,
  photo_id uuid not null references public.photos(id) on delete cascade,
  acquired_at date,
  note text check (note is null or char_length(note) <= 500),
  created_at timestamptz not null default now(),
  primary key (user_id, photo_id)
);

create table public.submissions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  submission_type text not null check (submission_type in ('new_photo', 'photo_correction', 'series_suggestion')),
  member_id text references public.members(id),
  photo_id uuid references public.photos(id) on delete set null,
  payload jsonb not null default '{}'::jsonb,
  asset_path text,
  status public.submission_status not null default 'pending',
  reviewer_id uuid references auth.users(id) on delete set null,
  reviewer_note text check (reviewer_note is null or char_length(reviewer_note) <= 2000),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.moderation_logs (
  id bigint generated always as identity primary key,
  submission_id uuid not null references public.submissions(id) on delete cascade,
  actor_id uuid not null references auth.users(id),
  action text not null check (action in ('approved', 'rejected', 'needs_changes')),
  note text,
  created_at timestamptz not null default now()
);

create table public.releases (
  id bigint generated always as identity primary key,
  version text not null unique,
  manifest jsonb not null default '{}'::jsonb,
  published_at timestamptz not null default now(),
  published_by uuid references auth.users(id) on delete set null,
  is_current boolean not null default false
);

create unique index releases_one_current on public.releases (is_current) where is_current;
create index photos_member_status_idx on public.photos(member_id, status);
create index photos_series_idx on public.photos(series_id);
create index submissions_user_created_idx on public.submissions(user_id, created_at desc);
create index submissions_status_created_idx on public.submissions(status, created_at);

create or replace function public.is_reviewer_or_admin()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.user_roles ur
    where ur.user_id = (select auth.uid())
      and ur.role in ('reviewer', 'admin')
  );
$$;

create or replace function public.is_admin()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.user_roles ur
    where ur.user_id = (select auth.uid())
      and ur.role = 'admin'
  );
$$;

revoke all on function public.is_reviewer_or_admin() from public;
revoke all on function public.is_admin() from public;
grant execute on function public.is_reviewer_or_admin() to authenticated;
grant execute on function public.is_admin() to authenticated;

create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'display_name', ''), 'Nogizaka Fan')
  );
  insert into public.user_roles (user_id, role) values (new.id, 'member');
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.members enable row level security;
alter table public.photo_series enable row level security;
alter table public.photos enable row level security;
alter table public.photo_assets enable row level security;
alter table public.favorites enable row level security;
alter table public.owned_photos enable row level security;
alter table public.submissions enable row level security;
alter table public.moderation_logs enable row level security;
alter table public.releases enable row level security;

create policy "profiles are publicly readable" on public.profiles
  for select to anon, authenticated using (true);
create policy "users update own profile" on public.profiles
  for update to authenticated using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);
create policy "roles visible to self or admin" on public.user_roles
  for select to authenticated using ((select auth.uid()) = user_id or public.is_admin());

create policy "active members are public" on public.members
  for select to anon, authenticated using (is_active);
create policy "published series are public" on public.photo_series
  for select to anon, authenticated using (status = 'published');
create policy "published photos are public" on public.photos
  for select to anon, authenticated using (status = 'published');
create policy "published assets are public" on public.photo_assets
  for select to anon, authenticated using (
    exists (select 1 from public.photos p where p.id = photo_id and p.status = 'published')
  );
create policy "users manage own favorites" on public.favorites
  for all to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "users manage own owned photos" on public.owned_photos
  for all to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "users read own submissions" on public.submissions
  for select to authenticated using ((select auth.uid()) = user_id or public.is_reviewer_or_admin());
create policy "users create own submissions" on public.submissions
  for insert to authenticated with check ((select auth.uid()) = user_id and status = 'pending');
create policy "reviewers update submissions" on public.submissions
  for update to authenticated using (public.is_reviewer_or_admin())
  with check (public.is_reviewer_or_admin());
create policy "reviewers read moderation logs" on public.moderation_logs
  for select to authenticated using (public.is_reviewer_or_admin());
create policy "published releases are public" on public.releases
  for select to anon, authenticated using (is_current);

-- Intentionally no client-side INSERT/UPDATE policies for user_roles, members,
-- photo_series, photos, photo_assets, moderation_logs or releases.
-- Privileged publication/review operations must be implemented server-side.
-- Apply after 0001, before enabling public access.
drop policy "profiles are publicly readable" on public.profiles;
create policy "read own profile" on public.profiles
  for select to authenticated using ((select auth.uid()) = id);

drop policy "reviewers update submissions" on public.submissions;
alter policy "users create own submissions" on public.submissions
  with check ((select auth.uid()) = user_id and status = 'pending'
    and reviewer_id is null and reviewer_note is null and reviewed_at is null);

-- Explicit grants for projects with default Data API privileges disabled.
revoke all on public.profiles, public.user_roles, public.submissions, public.moderation_logs
  from public, anon, authenticated;
grant select on public.profiles, public.user_roles, public.submissions, public.moderation_logs to authenticated;
grant update (display_name, username, avatar_path, bio) on public.profiles to authenticated;
grant insert (user_id, submission_type, member_id, photo_id, payload, asset_path) on public.submissions to authenticated;
grant select on public.members, public.photo_series, public.photos, public.photo_assets, public.releases to anon, authenticated;
grant select, insert, update, delete on public.favorites, public.owned_photos to authenticated;

-- Include accounts registered before the trigger existed.
insert into public.profiles (id) select id from auth.users on conflict (id) do nothing;
insert into public.user_roles (user_id, role)
select id, 'member' from auth.users u where not exists
  (select 1 from public.user_roles r where r.user_id = u.id)
on conflict do nothing;

commit;
select count(*) as v2_tables, count(*) filter (where relrowsecurity) as rls_enabled
from pg_class where relnamespace='public'::regnamespace and relkind='r'
and relname in ('profiles','user_roles','members','photo_series','photos','photo_assets','favorites','owned_photos','submissions','moderation_logs','releases');
