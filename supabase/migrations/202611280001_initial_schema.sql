-- Project Bridge v0.2 — PostgreSQL source of truth (external Supabase).
-- Apply once to a new Supabase project. This migration does not import or alter legacy data.
create extension if not exists pgcrypto;
create schema if not exists private;
revoke all on schema private from public, anon, authenticated, service_role;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  locale text not null default 'en' check (locale in ('en','cs')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 120),
  slug text not null,
  description text not null default '',
  color text not null default '#83a7ff',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz,
  unique (owner_id, slug),
  unique (id, owner_id)
);

create table if not exists public.entries (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  type text not null default 'knowledge' check (length(trim(type)) between 1 and 60),
  title text not null check (length(trim(title)) between 1 and 240),
  content_md text not null default '',
  tags text[] not null default '{}',
  occurred_at timestamptz not null default now(),
  provenance text not null default 'user_confirmed' check (provenance in ('user_confirmed','ai_proposed','unverified')),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint entries_project_owner_match foreign key (project_id, owner_id) references public.projects(id, owner_id) on delete cascade,
  unique (id, owner_id)
);

create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check (length(trim(title)) between 1 and 240),
  notes text not null default '',
  status text not null default 'open' check (status in ('open','in_progress','done')),
  due_at date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint tasks_project_owner_match foreign key (project_id, owner_id) references public.projects(id, owner_id) on delete cascade
);

create table if not exists public.ai_profiles (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null unique references public.projects(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  role text not null default '',
  instructions text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ai_profiles_project_owner_match foreign key (project_id, owner_id) references public.projects(id, owner_id) on delete cascade
);

create table if not exists public.assets (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  entry_id uuid,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  bucket text not null default 'project-assets' check (bucket = 'project-assets'),
  object_path text not null unique,
  original_name text not null,
  mime_type text not null default 'application/octet-stream',
  size_bytes bigint not null check (size_bytes >= 0 and size_bytes <= 25000000),
  created_at timestamptz not null default now(),
  foreign key(project_id, owner_id) references public.projects(id, owner_id) on delete cascade,
  foreign key(entry_id, owner_id) references public.entries(id, owner_id) on delete cascade
);

create index if not exists projects_owner_active_idx on public.projects(owner_id, archived_at, updated_at desc);
create index if not exists entries_project_date_idx on public.entries(project_id, occurred_at desc);
create index if not exists entries_owner_updated_idx on public.entries(owner_id, updated_at desc);
create index if not exists entries_tags_gin_idx on public.entries using gin(tags);
create index if not exists tasks_project_status_idx on public.tasks(project_id, status, due_at);
create index if not exists assets_project_idx on public.assets(project_id, created_at desc);
create index if not exists assets_entry_idx on public.assets(entry_id) where entry_id is not null;

create or replace function private.touch_updated_at() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end; $$;
revoke all on function private.touch_updated_at() from public, anon, authenticated, service_role;
drop trigger if exists projects_touch_updated_at on public.projects;
create trigger projects_touch_updated_at before update on public.projects for each row execute function private.touch_updated_at();
drop trigger if exists entries_touch_updated_at on public.entries;
create trigger entries_touch_updated_at before update on public.entries for each row execute function private.touch_updated_at();
drop trigger if exists tasks_touch_updated_at on public.tasks;
create trigger tasks_touch_updated_at before update on public.tasks for each row execute function private.touch_updated_at();
drop trigger if exists ai_profiles_touch_updated_at on public.ai_profiles;
create trigger ai_profiles_touch_updated_at before update on public.ai_profiles for each row execute function private.touch_updated_at();

create or replace function private.create_profile_for_user() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles(id, display_name) values (new.id, coalesce(new.raw_user_meta_data ->> 'name', '')) on conflict (id) do nothing;
  return new;
end; $$;
revoke all on function private.create_profile_for_user() from public, anon, authenticated, service_role;
drop trigger if exists auth_user_profile on auth.users;
create trigger auth_user_profile after insert on auth.users for each row execute function private.create_profile_for_user();

alter table public.profiles enable row level security;
alter table public.projects enable row level security;
alter table public.entries enable row level security;
alter table public.tasks enable row level security;
alter table public.ai_profiles enable row level security;
alter table public.assets enable row level security;

create policy "profile owner reads profile" on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy "owner reads projects" on public.projects for select to authenticated using (owner_id = (select auth.uid()));
create policy "owner creates projects" on public.projects for insert to authenticated with check (owner_id = (select auth.uid()));
create policy "owner updates projects" on public.projects for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "owner reads entries" on public.entries for select to authenticated using (owner_id = (select auth.uid()));
create policy "owner creates entries" on public.entries for insert to authenticated with check (owner_id = (select auth.uid()) and exists (select 1 from public.projects p where p.id = project_id and p.owner_id = (select auth.uid())));
create policy "owner reads tasks" on public.tasks for select to authenticated using (owner_id = (select auth.uid()));
create policy "owner creates tasks" on public.tasks for insert to authenticated with check (owner_id = (select auth.uid()) and exists (select 1 from public.projects p where p.id = project_id and p.owner_id = (select auth.uid())));
create policy "owner updates tasks" on public.tasks for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()) and exists (select 1 from public.projects p where p.id = project_id and p.owner_id = (select auth.uid())));
create policy "owner reads ai profiles" on public.ai_profiles for select to authenticated using (owner_id = (select auth.uid()));
create policy "owner creates ai profiles" on public.ai_profiles for insert to authenticated with check (owner_id = (select auth.uid()) and exists (select 1 from public.projects p where p.id = project_id and p.owner_id = (select auth.uid())));
create policy "owner updates ai profiles" on public.ai_profiles for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()) and exists (select 1 from public.projects p where p.id = project_id and p.owner_id = (select auth.uid())));
create policy "owner reads assets" on public.assets for select to authenticated using (owner_id = (select auth.uid()));
create policy "owner creates assets" on public.assets for insert to authenticated with check (owner_id = (select auth.uid()) and exists (select 1 from public.projects p where p.id = project_id and p.owner_id = (select auth.uid())));

-- The Data API needs table privileges in addition to RLS policies.
grant usage on schema public to authenticated;
grant select on public.profiles to authenticated;
grant select, insert, update on public.projects, public.entries, public.tasks, public.ai_profiles, public.assets to authenticated;
alter default privileges for role postgres in schema public grant select, insert, update on tables to authenticated;

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('project-assets', 'project-assets', false, 25000000, null)
on conflict (id) do update set public = false, file_size_limit = 25000000;

create policy "private project asset owner select" on storage.objects for select to authenticated using (bucket_id = 'project-assets' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "private project asset owner insert" on storage.objects for insert to authenticated with check (bucket_id = 'project-assets' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "private project asset owner update" on storage.objects for update to authenticated using (bucket_id = 'project-assets' and (storage.foldername(name))[1] = (select auth.uid())::text) with check (bucket_id = 'project-assets' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "private project asset owner delete" on storage.objects for delete to authenticated using (bucket_id = 'project-assets' and (storage.foldername(name))[1] = (select auth.uid())::text);
