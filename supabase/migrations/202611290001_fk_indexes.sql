-- Cover ownership and parent foreign keys used by cascades and RLS checks.
create index if not exists entries_project_owner_idx on public.entries(project_id, owner_id);
create index if not exists tasks_owner_idx on public.tasks(owner_id);
create index if not exists tasks_project_owner_idx on public.tasks(project_id, owner_id);
create index if not exists ai_profiles_owner_idx on public.ai_profiles(owner_id);
create index if not exists ai_profiles_project_owner_idx on public.ai_profiles(project_id, owner_id);
create index if not exists assets_owner_idx on public.assets(owner_id);
create index if not exists assets_project_owner_idx on public.assets(project_id, owner_id);
create index if not exists assets_entry_owner_idx on public.assets(entry_id, owner_id) where entry_id is not null;
