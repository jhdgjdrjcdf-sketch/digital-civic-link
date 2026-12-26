-- Civic Notification Center hardening and bounded dispatch.
-- Additive follow-up migration: do not edit an already-applied base migration.
-- Target: Digital Civic Link / lovable-sync-1793839517.

begin;

-- Mandatory security events are distinguished from optional category messages.
alter table public.notification_campaigns
  add column if not exists event_class text not null default 'optional';
alter table public.notification_campaigns
  add column if not exists recipient_cursor uuid;

alter table public.user_notifications
  add column if not exists event_class text not null default 'optional';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'notification_campaigns_event_class_check'
      and conrelid = 'public.notification_campaigns'::regclass
  ) then
    alter table public.notification_campaigns
      add constraint notification_campaigns_event_class_check
      check (event_class in ('optional', 'mandatory'));
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'user_notifications_event_class_check'
      and conrelid = 'public.user_notifications'::regclass
  ) then
    alter table public.user_notifications
      add constraint user_notifications_event_class_check
      check (event_class in ('optional', 'mandatory'));
  end if;
end;
$$;

-- Recipient UUIDs are not needed by the current admin UI. Keep only aggregate
-- campaign reporting available to notification managers.
revoke select on public.notification_campaign_recipients from authenticated;
drop policy if exists "CNC admins read recipients" on public.notification_campaign_recipients;

drop policy if exists "CNC admins read templates" on public.notification_templates;
create policy "CNC admins read templates" on public.notification_templates
  for select to authenticated using ((select public.cnc_is_notification_admin()));

create index if not exists notification_recipients_batch_idx
  on public.notification_campaign_recipients (campaign_id, channel, status, user_id);

-- Actor-aware scope validation is also used at dispatch time, so a scheduled
-- campaign cannot retain elevated targeting after its creator loses the role.
create or replace function public.cnc_campaign_creator_is_authorized(
  p_actor_id uuid,
  p_category text,
  p_audience_type text
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    exists (
      select 1 from public.user_roles ur
      where ur.user_id = p_actor_id
        and ur.role::text in ('super_admin', 'content_admin')
    )
    or (
      p_category = 'news'
      and p_audience_type in ('all_users', 'members', 'new_members', 'governorate')
      and exists (
        select 1 from public.user_roles ur
        where ur.user_id = p_actor_id and ur.role::text = 'news_editor'
      )
    )
    or (
      p_category = 'events'
      and p_audience_type in ('all_users', 'members', 'new_members', 'governorate')
      and exists (
        select 1 from public.user_roles ur
        where ur.user_id = p_actor_id and ur.role::text = 'event_manager'
      )
    )
    or (
      p_category = 'academy'
      and p_audience_type in ('students', 'instructors')
      and exists (
        select 1 from public.user_roles ur
        where ur.user_id = p_actor_id and ur.role::text = 'academy_manager'
      )
    ),
    false
  );
$$;
revoke all on function public.cnc_campaign_creator_is_authorized(uuid, text, text)
  from public, anon, authenticated;

-- Apply category and audience scope to campaign visibility as well as writes.
-- The wrapper exposes only the caller's own capability; it accepts no actor ID.
create or replace function public.cnc_can_manage_campaign_scope(
  p_category text,
  p_audience_type text
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.cnc_campaign_creator_is_authorized(
    (select auth.uid()), p_category, p_audience_type
  );
$$;
revoke all on function public.cnc_can_manage_campaign_scope(text, text) from public, anon;
grant execute on function public.cnc_can_manage_campaign_scope(text, text) to authenticated;

drop policy if exists "CNC admins read campaigns" on public.notification_campaigns;
create policy "CNC admins read campaigns" on public.notification_campaigns
  for select to authenticated
  using ((select public.cnc_can_manage_campaign_scope(category, audience_type)));

create or replace function public.cnc_assert_campaign_scope(
  p_category text,
  p_audience_type text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if not public.cnc_campaign_creator_is_authorized(auth.uid(), p_category, p_audience_type) then
    raise exception 'Your role cannot manage this category or audience' using errcode = '42501';
  end if;
end;
$$;
revoke all on function public.cnc_assert_campaign_scope(text, text) from public, anon, authenticated;

-- Keep preview/estimation semantics aligned with the keyset batch resolver.
create or replace function public.cnc_resolve_audience_internal(
  p_audience_type text,
  p_filters jsonb default '{}'::jsonb
)
returns table (user_id uuid)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_days integer := case
    when coalesce(p_filters->>'days', '') ~ '^[0-9]{1,4}$'
      then greatest(1, least(3650, (p_filters->>'days')::integer))
    else 30
  end;
  v_governorate text := nullif(trim(coalesce(p_filters->>'governorate', '')), '');
begin
  if p_audience_type = 'all_users' then
    return query select p.id from public.profiles p;
  elsif p_audience_type = 'members' then
    return query
      select distinct mc.applicant_id
      from public.membership_cards mc
      where mc.status = 'active'
        and (mc.expires_at is null or mc.expires_at > now());
  elsif p_audience_type = 'new_members' then
    return query
      select distinct mc.applicant_id
      from public.membership_cards mc
      where mc.status = 'active'
        and (mc.expires_at is null or mc.expires_at > now())
        and mc.issued_at >= now() - make_interval(days => v_days);
  elsif p_audience_type = 'students' then
    return query
      select distinct ce.user_id from public.course_enrollments ce
      where ce.status::text in ('enrolled', 'in_progress', 'completed');
  elsif p_audience_type = 'instructors' then
    return query
      select distinct ur.user_id from public.user_roles ur
      where ur.role::text = 'instructor';
  elsif p_audience_type = 'administrators' then
    return query
      select distinct ur.user_id from public.user_roles ur
      where ur.role::text in (
        'super_admin', 'content_admin', 'news_editor', 'event_manager',
        'moderator', 'transparency_manager', 'academy_manager'
      );
  elsif p_audience_type = 'specific_users' then
    if jsonb_typeof(coalesce(p_filters->'user_ids', '[]'::jsonb)) <> 'array' then
      raise exception 'user_ids must be a JSON array' using errcode = '22023';
    end if;
    if jsonb_array_length(coalesce(p_filters->'user_ids', '[]'::jsonb)) > 1000 then
      raise exception 'specific_users supports no more than 1000 UUIDs' using errcode = '22023';
    end if;
    return query
      select distinct p.id
      from jsonb_array_elements_text(coalesce(p_filters->'user_ids', '[]'::jsonb)) as ids(value)
      join public.profiles p on p.id = case
        when ids.value ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
          then ids.value::uuid
        else null
      end;
  elsif p_audience_type = 'governorate' then
    if v_governorate is null then
      raise exception 'A governorate must be selected' using errcode = '22023';
    end if;
    return query
      select distinct mc.applicant_id
      from public.membership_cards mc
      join public.membership_requests mr on mr.id = mc.membership_request_id
      where mc.status = 'active'
        and (mc.expires_at is null or mc.expires_at > now())
        and lower(trim(mr.governorate)) = lower(v_governorate);
  else
    raise exception 'Unsupported audience type: %', p_audience_type using errcode = '22023';
  end if;
end;
$$;
revoke all on function public.cnc_resolve_audience_internal(text, jsonb) from public, anon, authenticated;

-- The base audience resolver remains the source of truth. This eligibility
-- helper adds the same preference rule used by preview, estimates and dispatch.
create or replace function public.cnc_resolve_eligible_audience_internal(
  p_audience_type text,
  p_filters jsonb,
  p_category text,
  p_event_class text default 'optional'
)
returns table (user_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select distinct audience.user_id
  from public.cnc_resolve_audience_internal(
    p_audience_type,
    coalesce(p_filters, '{}'::jsonb)
  ) audience
  where p_event_class = 'mandatory'
     or not exists (
       select 1
       from public.notification_preferences pref
       where pref.user_id = audience.user_id
         and pref.category = p_category
         and pref.in_app_enabled = false
     );
$$;
revoke all on function public.cnc_resolve_eligible_audience_internal(text, jsonb, text, text)
  from public, anon, authenticated;

-- Replace the old two-argument preview RPC so callers cannot accidentally use
-- a count that ignores category preferences.
drop function if exists public.cnc_preview_audience(text, jsonb);
create function public.cnc_preview_audience(
  p_audience_type text,
  p_audience_filters jsonb default '{}'::jsonb,
  p_category text default 'general',
  p_event_class text default 'optional'
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count bigint;
begin
  if p_category is null or p_category not in ('general', 'news', 'academy', 'events', 'membership', 'polls', 'system', 'security') then
    raise exception 'Unsupported notification category' using errcode = '22023';
  end if;
  if coalesce(p_event_class, '') not in ('optional', 'mandatory') then
    raise exception 'Unsupported notification event class' using errcode = '22023';
  end if;
  perform public.cnc_assert_campaign_scope(p_category, p_audience_type);

  if p_event_class = 'mandatory'
     and (p_category <> 'security' or not exists (
       select 1 from public.user_roles ur
       where ur.user_id = (select auth.uid())
         and ur.role::text in ('super_admin', 'content_admin')
     )) then
    raise exception 'Only super/content administrators can create mandatory security events'
      using errcode = '42501';
  end if;

  select count(distinct audience.user_id) into v_count
  from public.cnc_resolve_eligible_audience_internal(
    p_audience_type,
    coalesce(p_audience_filters, '{}'::jsonb),
    p_category,
    p_event_class
  ) audience;
  return coalesce(v_count, 0);
end;
$$;
revoke all on function public.cnc_preview_audience(text, jsonb, text, text) from public, anon;
grant execute on function public.cnc_preview_audience(text, jsonb, text, text) to authenticated;

-- A keyset-paginated audience resolver. It avoids resolving and writing the
-- entire target population in a single notification transaction.
create or replace function public.cnc_resolve_audience_batch_internal(
  p_audience_type text,
  p_filters jsonb,
  p_after_user_id uuid,
  p_batch_size integer default 250
)
returns table (user_id uuid)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_days integer;
  v_governorate text := nullif(trim(coalesce(p_filters->>'governorate', '')), '');
  v_limit integer := greatest(1, least(1000, coalesce(p_batch_size, 250)));
begin
  v_days := case
    when coalesce(p_filters->>'days', '') ~ '^[0-9]{1,4}$'
      then greatest(1, least(3650, (p_filters->>'days')::integer))
    else 30
  end;

  if p_audience_type = 'all_users' then
    return query
      select p.id from public.profiles p
      where p_after_user_id is null or p.id > p_after_user_id
      order by p.id limit v_limit;
  elsif p_audience_type = 'members' then
    return query
      select distinct mc.applicant_id
      from public.membership_cards mc
      where mc.status = 'active'
        and (mc.expires_at is null or mc.expires_at > now())
        and (p_after_user_id is null or mc.applicant_id > p_after_user_id)
      order by mc.applicant_id limit v_limit;
  elsif p_audience_type = 'new_members' then
    -- "New member" is defined by card issuance, not application submission.
    return query
      select distinct mc.applicant_id
      from public.membership_cards mc
      where mc.status = 'active'
        and (mc.expires_at is null or mc.expires_at > now())
        and mc.issued_at >= now() - make_interval(days => v_days)
        and (p_after_user_id is null or mc.applicant_id > p_after_user_id)
      order by mc.applicant_id limit v_limit;
  elsif p_audience_type = 'students' then
    return query
      select distinct ce.user_id
      from public.course_enrollments ce
      where ce.status::text in ('enrolled', 'in_progress', 'completed')
        and (p_after_user_id is null or ce.user_id > p_after_user_id)
      order by ce.user_id limit v_limit;
  elsif p_audience_type = 'instructors' then
    return query
      select distinct ur.user_id
      from public.user_roles ur
      where ur.role::text = 'instructor'
        and (p_after_user_id is null or ur.user_id > p_after_user_id)
      order by ur.user_id limit v_limit;
  elsif p_audience_type = 'administrators' then
    return query
      select distinct ur.user_id
      from public.user_roles ur
      where ur.role::text in (
        'super_admin', 'content_admin', 'news_editor', 'event_manager',
        'moderator', 'transparency_manager', 'academy_manager'
      )
        and (p_after_user_id is null or ur.user_id > p_after_user_id)
      order by ur.user_id limit v_limit;
  elsif p_audience_type = 'specific_users' then
    if jsonb_typeof(coalesce(p_filters->'user_ids', '[]'::jsonb)) <> 'array' then
      raise exception 'user_ids must be a JSON array' using errcode = '22023';
    end if;
    if jsonb_array_length(coalesce(p_filters->'user_ids', '[]'::jsonb)) > 1000 then
      raise exception 'user_ids must contain no more than 1000 entries' using errcode = '22023';
    end if;
    return query
      select distinct p.id
      from jsonb_array_elements_text(coalesce(p_filters->'user_ids', '[]'::jsonb)) as ids(value)
      join public.profiles p on p.id = case
        when ids.value ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
          then ids.value::uuid
        else null
      end
      where p_after_user_id is null or p.id > p_after_user_id
      order by p.id limit v_limit;
  elsif p_audience_type = 'governorate' then
    if v_governorate is null then
      raise exception 'A governorate must be selected' using errcode = '22023';
    end if;
    return query
      select distinct mc.applicant_id
      from public.membership_cards mc
      join public.membership_requests mr on mr.id = mc.membership_request_id
      where mc.status = 'active'
        and (mc.expires_at is null or mc.expires_at > now())
        and lower(trim(mr.governorate)) = lower(v_governorate)
        and (p_after_user_id is null or mc.applicant_id > p_after_user_id)
      order by mc.applicant_id limit v_limit;
  else
    raise exception 'Unsupported audience type: %', p_audience_type using errcode = '22023';
  end if;
end;
$$;
revoke all on function public.cnc_resolve_audience_batch_internal(text, jsonb, uuid, integer)
  from public, anon, authenticated;

-- Batch dispatcher: each call processes at most 250 user IDs and commits its
-- own cursor. FOR UPDATE SKIP LOCKED prevents two workers from processing the
-- same campaign batch concurrently.
create or replace function public.cnc_dispatch_campaign_internal(p_campaign_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_campaign public.notification_campaigns%rowtype;
  v_batch_ids uuid[];
  v_last_user_id uuid;
  v_has_more boolean := false;
begin
  select * into v_campaign
  from public.notification_campaigns
  where id = p_campaign_id
  for update skip locked;

  if not found
     or v_campaign.status in ('sent', 'cancelled', 'failed')
     or (v_campaign.scheduled_at is not null and v_campaign.scheduled_at > now()) then
    return;
  end if;

  if not public.cnc_campaign_creator_is_authorized(
    v_campaign.created_by,
    v_campaign.category,
    v_campaign.audience_type
  ) then
    update public.notification_campaigns
    set status = 'failed', last_error = 'Campaign creator no longer has permission for this audience.', updated_at = now()
    where id = p_campaign_id;
    insert into public.notification_audit_logs (campaign_id, actor_id, action)
    values (p_campaign_id, v_campaign.created_by, 'campaign_blocked_authorization_changed');
    return;
  end if;

  if v_campaign.event_class = 'mandatory' and (
    v_campaign.category <> 'security'
    or not exists (
      select 1 from public.user_roles ur
      where ur.user_id = v_campaign.created_by
        and ur.role::text in ('super_admin', 'content_admin')
    )
  ) then
    update public.notification_campaigns
    set status = 'failed', last_error = 'Mandatory security event creator is no longer authorized.', updated_at = now()
    where id = p_campaign_id;
    insert into public.notification_audit_logs (campaign_id, actor_id, action)
    values (p_campaign_id, v_campaign.created_by, 'mandatory_event_blocked_authorization_changed');
    return;
  end if;

  update public.notification_campaigns
  set status = 'sending', last_error = null, updated_at = now()
  where id = p_campaign_id;

  select array_agg(batch.user_id order by batch.user_id)
  into v_batch_ids
  from public.cnc_resolve_audience_batch_internal(
    v_campaign.audience_type,
    v_campaign.audience_filters,
    v_campaign.recipient_cursor,
    250
  ) batch;

  if coalesce(array_length(v_batch_ids, 1), 0) = 0 then
    update public.notification_campaigns
    set status = 'sent', sent_at = coalesce(sent_at, now()), updated_at = now()
    where id = p_campaign_id;
  else
    v_last_user_id := v_batch_ids[array_length(v_batch_ids, 1)];

    insert into public.notification_campaign_recipients (
      campaign_id, user_id, channel, status
    )
    select p_campaign_id, ids.user_id, 'in_app', 'queued'
    from unnest(v_batch_ids) as ids(user_id)
    on conflict (campaign_id, user_id, channel) do nothing;

    insert into public.user_notifications (
      campaign_id, user_id, title, body, category, action_url, event_class
    )
    select
      p_campaign_id,
      recipient.user_id,
      v_campaign.title,
      v_campaign.body,
      v_campaign.category,
      v_campaign.action_url,
      v_campaign.event_class
    from public.notification_campaign_recipients recipient
    where recipient.campaign_id = p_campaign_id
      and recipient.channel = 'in_app'
      and recipient.status = 'queued'
      and recipient.user_id = any(v_batch_ids)
      and (
        v_campaign.event_class = 'mandatory'
        or not exists (
          select 1
          from public.notification_preferences pref
          where pref.user_id = recipient.user_id
            and pref.category = v_campaign.category
            and pref.in_app_enabled = false
        )
      )
    on conflict (campaign_id, user_id) do nothing;

    update public.notification_campaign_recipients recipient
    set
      status = case
        when exists (
          select 1 from public.user_notifications un
          where un.campaign_id = p_campaign_id and un.user_id = recipient.user_id
        ) then 'delivered'
        else 'skipped'
      end,
      delivered_at = case
        when exists (
          select 1 from public.user_notifications un
          where un.campaign_id = p_campaign_id and un.user_id = recipient.user_id
        ) then coalesce(recipient.delivered_at, now())
        else null
      end
    where recipient.campaign_id = p_campaign_id
      and recipient.channel = 'in_app'
      and recipient.status = 'queued'
      and recipient.user_id = any(v_batch_ids);

    select exists (
      select 1
      from public.cnc_resolve_audience_batch_internal(
        v_campaign.audience_type,
        v_campaign.audience_filters,
        v_last_user_id,
        1
      )
    ) into v_has_more;

    update public.notification_campaigns
    set
      recipient_cursor = v_last_user_id,
      status = case when v_has_more then 'sending' else 'sent' end,
      sent_at = case when v_has_more then sent_at else coalesce(sent_at, now()) end,
      recipient_count = (
        select count(*)::integer from public.notification_campaign_recipients
        where campaign_id = p_campaign_id and channel = 'in_app'
      ),
      delivered_count = (
        select count(*)::integer from public.notification_campaign_recipients
        where campaign_id = p_campaign_id and channel = 'in_app' and status = 'delivered'
      ),
      skipped_count = (
        select count(*)::integer from public.notification_campaign_recipients
        where campaign_id = p_campaign_id and channel = 'in_app' and status = 'skipped'
      ),
      failed_count = (
        select count(*)::integer from public.notification_campaign_recipients
        where campaign_id = p_campaign_id and channel = 'in_app' and status = 'failed'
      ),
      updated_at = now()
    where id = p_campaign_id;
  end if;

  insert into public.notification_audit_logs (campaign_id, actor_id, action, details)
  values (
    p_campaign_id,
    auth.uid(),
    'campaign_batch_dispatched',
    jsonb_build_object(
      'channel', 'in_app',
      'batch_size', coalesce(array_length(v_batch_ids, 1), 0),
      'completed', not coalesce(v_has_more, false)
    )
  );
end;
$$;
revoke all on function public.cnc_dispatch_campaign_internal(uuid) from public, anon, authenticated;

-- Keep the user-facing API signature unique and require the event class.
drop function if exists public.cnc_create_campaign(text, text, text, text, jsonb, text, timestamptz, boolean);
create function public.cnc_create_campaign(
  p_title text,
  p_body text,
  p_category text,
  p_audience_type text,
  p_audience_filters jsonb default '{}'::jsonb,
  p_action_url text default null,
  p_scheduled_at timestamptz default null,
  p_send_now boolean default false,
  p_event_class text default 'optional'
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_count bigint;
  v_base_count bigint;
  v_status text;
  v_max_recipients bigint;
begin
  perform public.cnc_assert_campaign_scope(p_category, p_audience_type);

  if p_title is null or char_length(trim(p_title)) < 3 or char_length(p_title) > 180 then
    raise exception 'Title must be between 3 and 180 characters' using errcode = '22023';
  end if;
  if p_body is null or char_length(trim(p_body)) < 1 or char_length(p_body) > 5000 then
    raise exception 'Message must be between 1 and 5000 characters' using errcode = '22023';
  end if;
  if p_category is null or p_category not in ('general', 'news', 'academy', 'events', 'membership', 'polls', 'system', 'security') then
    raise exception 'Unsupported notification category' using errcode = '22023';
  end if;
  if coalesce(p_event_class, '') not in ('optional', 'mandatory') then
    raise exception 'Unsupported notification event class' using errcode = '22023';
  end if;
  if p_event_class = 'mandatory'
     and (p_category <> 'security' or not exists (
       select 1 from public.user_roles ur
       where ur.user_id = (select auth.uid())
         and ur.role::text in ('super_admin', 'content_admin')
     )) then
    raise exception 'Only super/content administrators can create mandatory security events'
      using errcode = '42501';
  end if;
  if p_action_url is not null and (
    p_action_url !~ '^/[A-Za-z0-9_./?=&%-]*$' or left(p_action_url, 2) = '//'
  ) then
    raise exception 'Action URL must be a safe internal path' using errcode = '22023';
  end if;
  if p_send_now and p_scheduled_at is not null then
    raise exception 'Choose either immediate sending or scheduling, not both' using errcode = '22023';
  end if;
  if not p_send_now and p_scheduled_at is not null and p_scheduled_at <= now() then
    raise exception 'Scheduled time must be in the future' using errcode = '22023';
  end if;
  if p_audience_type = 'specific_users' then
    if jsonb_typeof(coalesce(p_audience_filters->'user_ids', '[]'::jsonb)) <> 'array' then
      raise exception 'user_ids must be a JSON array' using errcode = '22023';
    end if;
    if jsonb_array_length(coalesce(p_audience_filters->'user_ids', '[]'::jsonb)) = 0
       or jsonb_array_length(coalesce(p_audience_filters->'user_ids', '[]'::jsonb)) > 1000 then
      raise exception 'specific_users requires between 1 and 1000 user IDs' using errcode = '22023';
    end if;
  end if;

  v_max_recipients := case
    when exists (
      select 1 from public.user_roles ur
      where ur.user_id = (select auth.uid())
        and ur.role::text in ('super_admin', 'content_admin')
    ) then 50000
    else 10000
  end;

  -- Cap the full source audience, including users who opted out, so skipped
  -- recipients cannot bypass the database work bound.
  select count(distinct audience.user_id) into v_base_count
  from public.cnc_resolve_audience_internal(
    p_audience_type,
    coalesce(p_audience_filters, '{}'::jsonb)
  ) audience;
  if v_base_count > v_max_recipients then
    raise exception 'Base audience exceeds the current role limit of % recipients', v_max_recipients
      using errcode = '22023';
  end if;

  select count(distinct audience.user_id) into v_count
  from public.cnc_resolve_eligible_audience_internal(
    p_audience_type,
    coalesce(p_audience_filters, '{}'::jsonb),
    p_category,
    p_event_class
  ) audience;

  v_status := case when p_send_now then 'sending'
                   when p_scheduled_at is not null then 'scheduled'
                   else 'draft' end;

  insert into public.notification_campaigns (
    title, body, category, audience_type, audience_filters,
    action_url, event_class, status, scheduled_at, estimated_recipients,
    created_by
  ) values (
    trim(p_title), trim(p_body), p_category, p_audience_type,
    coalesce(p_audience_filters, '{}'::jsonb), p_action_url,
    p_event_class, v_status, p_scheduled_at, v_count, auth.uid()
  ) returning id into v_id;

  if p_send_now then
    -- The first batch is synchronous. The scheduler continues remaining batches.
    perform public.cnc_dispatch_campaign_internal(v_id);
  end if;

  insert into public.notification_audit_logs (campaign_id, actor_id, action, details)
  values (
    v_id,
    auth.uid(),
    case when p_send_now then 'campaign_created_and_started'
         when p_scheduled_at is not null then 'campaign_scheduled'
         else 'campaign_draft_created' end,
    jsonb_build_object(
      'audience_type', p_audience_type,
      'estimated_recipients', v_count,
      'event_class', p_event_class
    )
  );
  return v_id;
end;
$$;
revoke all on function public.cnc_create_campaign(text, text, text, text, jsonb, text, timestamptz, boolean, text)
  from public, anon;
grant execute on function public.cnc_create_campaign(text, text, text, text, jsonb, text, timestamptz, boolean, text)
  to authenticated;


-- A specialist manager may cancel only campaigns in their own category and
-- permitted audience scope. Super/content admins retain global capability.
create or replace function public.cnc_cancel_campaign(p_campaign_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_campaign public.notification_campaigns%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select * into v_campaign
  from public.notification_campaigns
  where id = p_campaign_id;

  if not found then
    return false;
  end if;

  if not public.cnc_campaign_creator_is_authorized(
    auth.uid(), v_campaign.category, v_campaign.audience_type
  ) then
    raise exception 'Your role cannot manage this campaign' using errcode = '42501';
  end if;

  update public.notification_campaigns
  set status = 'cancelled', updated_at = now()
  where id = p_campaign_id and status in ('draft', 'scheduled');

  if not found then
    return false;
  end if;

  insert into public.notification_audit_logs (campaign_id, actor_id, action)
  values (p_campaign_id, auth.uid(), 'campaign_cancelled');

  return true;
end;
$$;
revoke all on function public.cnc_cancel_campaign(uuid) from public, anon;
grant execute on function public.cnc_cancel_campaign(uuid) to authenticated;

-- Process scheduled campaigns and previously-started campaigns one bounded
-- batch each. The RPC returns the number of campaign batches attempted.
create or replace function public.cnc_dispatch_due_campaigns()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_campaign record;
  v_processed integer := 0;
begin
  for v_campaign in
    select id
    from public.notification_campaigns
    where status in ('scheduled', 'sending')
      and (scheduled_at is null or scheduled_at <= now())
    order by coalesce(scheduled_at, created_at) asc
    limit 20
    for update skip locked
  loop
    begin
      perform public.cnc_dispatch_campaign_internal(v_campaign.id);
      v_processed := v_processed + 1;
    exception when others then
      update public.notification_campaigns
      set status = 'failed', last_error = left(sqlerrm, 1000), updated_at = now()
      where id = v_campaign.id and status not in ('sent', 'cancelled');
    end;
  end loop;
  return v_processed;
end;
$$;
revoke all on function public.cnc_dispatch_due_campaigns() from public, anon, authenticated;
grant execute on function public.cnc_dispatch_due_campaigns() to service_role;

-- A read-only downstream readiness check; it never dispatches campaigns.
create or replace function public.cnc_worker_health()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'ok', true,
    'database_time', now(),
    'due_campaigns', (
      select count(*) from public.notification_campaigns
      where status = 'scheduled' and scheduled_at <= now()
    ),
    'sending_campaigns', (
      select count(*) from public.notification_campaigns where status = 'sending'
    )
  );
$$;
revoke all on function public.cnc_worker_health() from public, anon, authenticated;
grant execute on function public.cnc_worker_health() to service_role;

commit;
