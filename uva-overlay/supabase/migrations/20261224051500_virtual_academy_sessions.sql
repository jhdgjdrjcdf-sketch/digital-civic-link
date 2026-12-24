-- Universal Virtual Academy: additive schema only; keeps existing courses, enrollments and auth.
create table if not exists public.virtual_class_sessions (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  title text not null check (length(btrim(title)) between 1 and 180),
  description text not null default '',
  status text not null default 'scheduled' check (status in ('scheduled', 'live', 'ended')),
  host_user_id uuid not null references auth.users(id) on delete restrict,
  livekit_room_name text not null unique default ('dcl_' || replace(gen_random_uuid()::text, '-', '')),
  starts_at timestamptz,
  ended_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ended_at is null or status = 'ended')
);

create or replace function public.virtual_class_assign_room_name()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  new.livekit_room_name := 'dcl_' || replace(gen_random_uuid()::text, '-', '');
  return new;
end;
$$;

drop trigger if exists virtual_class_assign_room_name_trigger on public.virtual_class_sessions;
create trigger virtual_class_assign_room_name_trigger
before insert on public.virtual_class_sessions
for each row execute function public.virtual_class_assign_room_name();

create index if not exists virtual_class_sessions_course_status_idx
  on public.virtual_class_sessions(course_id, status, starts_at);

create table if not exists public.virtual_class_participants (
  session_id uuid not null references public.virtual_class_sessions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'student' check (role in ('student', 'instructor')),
  joined_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  left_at timestamptz,
  hand_raised boolean not null default false,
  mic_allowed boolean not null default false,
  primary key (session_id, user_id)
);

create or replace function public.virtual_class_session_before_update()
returns trigger language plpgsql set search_path = public
as $$
begin
  if old.status = 'ended' and new.status <> 'ended' then
    raise exception 'ended sessions cannot be reopened';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists virtual_class_session_before_update_trigger on public.virtual_class_sessions;
create trigger virtual_class_session_before_update_trigger
before update on public.virtual_class_sessions
for each row execute function public.virtual_class_session_before_update();

create index if not exists virtual_class_participants_session_active_idx
  on public.virtual_class_participants(session_id, joined_at) where left_at is null;

create or replace function public.virtual_class_can_manage(_session_id uuid, _user_id uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select exists (
    select 1
    from public.virtual_class_sessions s
    where _user_id = auth.uid()
      and s.id = _session_id
      and (
        s.host_user_id = _user_id
        or public.is_course_staff(s.course_id, _user_id)
        or public.has_role('academy_manager'::public.app_role, _user_id)
        or public.has_role('super_admin'::public.app_role, _user_id)
      )
  );
$$;

create or replace function public.virtual_class_can_access(_session_id uuid, _user_id uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select exists (
    select 1
    from public.virtual_class_sessions s
    join public.courses c on c.id = s.course_id
    where _user_id = auth.uid()
      and s.id = _session_id
      and s.status <> 'ended'
      and (
        public.virtual_class_can_manage(s.id, _user_id)
        or (c.status = 'published' and exists (
          select 1 from public.course_enrollments e
          where e.course_id = s.course_id
            and e.user_id = _user_id
            and e.status in ('enrolled', 'in_progress', 'completed')
        ))
      )
  );
$$;

alter table public.virtual_class_sessions enable row level security;
alter table public.virtual_class_participants enable row level security;

-- Recreate only this feature's policies so rerunning the migration remains deterministic.
drop policy if exists virtual_class_sessions_select_authorized on public.virtual_class_sessions;
create policy virtual_class_sessions_select_authorized
  on public.virtual_class_sessions for select to authenticated
  using (public.virtual_class_can_access(id, auth.uid()));

drop policy if exists virtual_class_sessions_insert_course_staff on public.virtual_class_sessions;
create policy virtual_class_sessions_insert_course_staff
  on public.virtual_class_sessions for insert to authenticated
  with check (
    host_user_id = auth.uid()
    and status = 'scheduled'
    and ended_at is null
    and (
      public.is_course_staff(course_id, auth.uid())
      or public.has_role('academy_manager'::public.app_role, auth.uid())
      or public.has_role('super_admin'::public.app_role, auth.uid())
    )
  );

drop policy if exists virtual_class_sessions_update_managers on public.virtual_class_sessions;
create policy virtual_class_sessions_update_managers
  on public.virtual_class_sessions for update to authenticated
  using (public.virtual_class_can_manage(id, auth.uid()))
  with check (public.virtual_class_can_manage(id, auth.uid()));

drop policy if exists virtual_class_participants_select_authorized on public.virtual_class_participants;
create policy virtual_class_participants_select_authorized
  on public.virtual_class_participants for select to authenticated
  using (public.virtual_class_can_access(session_id, auth.uid()));

drop policy if exists virtual_class_participants_insert_self_or_manager on public.virtual_class_participants;
create policy virtual_class_participants_insert_self_or_manager
  on public.virtual_class_participants for insert to authenticated
  with check (
    (user_id = auth.uid() and role = 'student' and mic_allowed = false and not hand_raised and public.virtual_class_can_access(session_id, auth.uid()))
    or public.virtual_class_can_manage(session_id, auth.uid())
  );

-- Sensitive participant fields (role/mic_allowed) are only changed via checked RPCs.
drop policy if exists virtual_class_participants_update_self_or_manager on public.virtual_class_participants;
drop policy if exists virtual_class_participants_update_managers on public.virtual_class_participants;
create policy virtual_class_participants_update_managers
  on public.virtual_class_participants for update to authenticated
  using (public.virtual_class_can_manage(session_id, auth.uid()))
  with check (public.virtual_class_can_manage(session_id, auth.uid()));

create or replace function public.virtual_class_join(_session_id uuid)
returns void language plpgsql security definer set search_path = public, auth
as $$
declare _role text;
begin
  if auth.uid() is null or not public.virtual_class_can_access(_session_id, auth.uid()) then
    raise exception 'not authorized';
  end if;
  _role := case when public.virtual_class_can_manage(_session_id, auth.uid()) then 'instructor' else 'student' end;
  insert into public.virtual_class_participants(session_id, user_id, role, joined_at, last_seen_at, left_at)
  values (_session_id, auth.uid(), _role, now(), now(), null)
  on conflict (session_id, user_id) do update
    set role = excluded.role, joined_at = now(), last_seen_at = now(), left_at = null;
end;
$$;

create or replace function public.virtual_class_leave(_session_id uuid)
returns void language plpgsql security definer set search_path = public, auth
as $$
begin
  update public.virtual_class_participants
    set left_at = now(), hand_raised = false
    where session_id = _session_id and user_id = auth.uid();
end;
$$;

create or replace function public.virtual_class_raise_hand(_session_id uuid)
returns void language plpgsql security definer set search_path = public, auth
as $$
begin
  if auth.uid() is null or not public.virtual_class_can_access(_session_id, auth.uid()) then
    raise exception 'not authorized';
  end if;
  perform public.virtual_class_join(_session_id);
  update public.virtual_class_participants set hand_raised = true, last_seen_at = now()
    where session_id = _session_id and user_id = auth.uid();
end;
$$;

create or replace function public.virtual_class_set_mic_permission(_session_id uuid, _user_id uuid, _allowed boolean)
returns void language plpgsql security definer set search_path = public, auth
as $$
begin
  if auth.uid() is null or not public.virtual_class_can_manage(_session_id, auth.uid()) then
    raise exception 'not authorized';
  end if;
  if not exists (
    select 1 from public.virtual_class_sessions s
    join public.courses c on c.id = s.course_id
    where s.id = _session_id and s.status <> 'ended'
      and (
        s.host_user_id = _user_id
        or public.is_course_staff(s.course_id, _user_id)
        or public.has_role('academy_manager'::public.app_role, _user_id)
        or public.has_role('super_admin'::public.app_role, _user_id)
        or (c.status = 'published' and exists (
          select 1 from public.course_enrollments e
          where e.course_id = s.course_id and e.user_id = _user_id
            and e.status in ('enrolled', 'in_progress', 'completed')
        ))
      )
  ) then
    raise exception 'target participant is not authorized for this session';
  end if;
  insert into public.virtual_class_participants(session_id, user_id, role, mic_allowed)
  values (_session_id, _user_id, 'student', _allowed)
  on conflict (session_id, user_id) do update set mic_allowed = excluded.mic_allowed;
end;
$$;

revoke all on function public.virtual_class_can_access(uuid, uuid) from public, anon;
revoke all on function public.virtual_class_can_manage(uuid, uuid) from public, anon;
revoke all on function public.virtual_class_join(uuid) from public, anon;
revoke all on function public.virtual_class_leave(uuid) from public, anon;
revoke all on function public.virtual_class_raise_hand(uuid) from public, anon;
revoke all on function public.virtual_class_set_mic_permission(uuid, uuid, boolean) from public, anon;
grant select, insert on public.virtual_class_sessions to authenticated;
grant update (title, description, status, starts_at, ended_at, updated_at) on public.virtual_class_sessions to authenticated;
grant select, insert on public.virtual_class_participants to authenticated;
grant execute on function public.virtual_class_can_access(uuid, uuid) to authenticated;
grant execute on function public.virtual_class_can_manage(uuid, uuid) to authenticated;
grant execute on function public.virtual_class_join(uuid) to authenticated;
grant execute on function public.virtual_class_leave(uuid) to authenticated;
grant execute on function public.virtual_class_raise_hand(uuid) to authenticated;
grant execute on function public.virtual_class_set_mic_permission(uuid, uuid, boolean) to authenticated;
