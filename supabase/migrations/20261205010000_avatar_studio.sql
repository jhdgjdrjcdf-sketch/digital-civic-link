-- DCL Avatar Studio Phase 1
-- Additive migration: does not alter existing auth, membership, or academy tables.

create table if not exists public.avatar_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  avatar_config jsonb not null default '{"gender":"male","hairstyle":"curly","outfit":"formal","hairColor":"#30221f","skinTone":"#dca77f","outfitColor":"#171b20"}'::jsonb,
  model_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint avatar_config_is_object check (jsonb_typeof(avatar_config) = 'object')
);

alter table public.avatar_profiles enable row level security;

drop policy if exists "Users can read their own avatar" on public.avatar_profiles;
create policy "Users can read their own avatar"
on public.avatar_profiles for select to authenticated
using ((select auth.uid()) = user_id);

drop policy if exists "Users can insert their own avatar" on public.avatar_profiles;
create policy "Users can insert their own avatar"
on public.avatar_profiles for insert to authenticated
with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update their own avatar" on public.avatar_profiles;
create policy "Users can update their own avatar"
on public.avatar_profiles for update to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

-- Private bucket reserved for future user-uploaded GLB/VRM assets.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatar-assets', 'avatar-assets', false, 20971520, array['model/gltf-binary', 'model/gltf+json', 'application/octet-stream'])
on conflict (id) do nothing;

drop policy if exists "Users can read their own avatar assets" on storage.objects;
create policy "Users can read their own avatar assets"
on storage.objects for select to authenticated
using (bucket_id = 'avatar-assets' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "Users can upload their own avatar assets" on storage.objects;
create policy "Users can upload their own avatar assets"
on storage.objects for insert to authenticated
with check (bucket_id = 'avatar-assets' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "Users can update their own avatar assets" on storage.objects;
create policy "Users can update their own avatar assets"
on storage.objects for update to authenticated
using (bucket_id = 'avatar-assets' and (storage.foldername(name))[1] = (select auth.uid())::text)
with check (bucket_id = 'avatar-assets' and (storage.foldername(name))[1] = (select auth.uid())::text);
