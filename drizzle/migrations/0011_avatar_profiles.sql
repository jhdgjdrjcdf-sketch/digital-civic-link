create table if not exists public.avatar_profiles (
  user_id uuid primary key,
  avatar_config jsonb not null default '{}'::jsonb,
  model_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint avatar_config_is_object check (jsonb_typeof(avatar_config) = 'object')
);
grant select, insert, update on public.avatar_profiles to authenticated;
grant all on public.avatar_profiles to service_role;
alter table public.avatar_profiles enable row level security;
create policy "own avatar read" on public.avatar_profiles for select to authenticated using ((select auth.uid()) = user_id);
create policy "own avatar insert" on public.avatar_profiles for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "own avatar update" on public.avatar_profiles for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);