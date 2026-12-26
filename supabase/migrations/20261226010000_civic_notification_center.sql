-- Civic Notification Center (CNC)
-- Additive migration for the Digital Civic Link Supabase project.
-- Requires existing public.profiles, public.user_roles, public.has_role,
-- public.membership_cards, public.membership_requests and public.course_enrollments.

begin;

create or replace function public.cnc_is_notification_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_roles ur
    where ur.user_id = (select auth.uid())
      and ur.role::text in (
        'super_admin',
        'content_admin',
        'news_editor',
        'event_manager',
        'academy_manager'
      )
  );
$$;

revoke all on function public.cnc_is_notification_admin() from public, anon;
grant execute on function public.cnc_is_notification_admin() to authenticated;

create table if not exists public.notification_campaigns (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 3 and 180),
  body text not null check (char_length(body) between 1 and 5000),
  category text not null check (category in (
    'general', 'news', 'academy', 'events', 'membership', 'polls', 'system', 'security'
  )),
  audience_type text not null check (audience_type in (
    'all_users', 'members', 'new_members', 'students', 'instructors',
    'administrators', 'specific_users', 'governorate'
  )),
  audience_filters jsonb not null default '{}'::jsonb,
  action_url text,
  status text not null default 'draft' check (status in (
    'draft', 'scheduled', 'sending', 'sent', 'cancelled', 'failed'
  )),
  scheduled_at timestamptz,
  sent_at timestamptz,
  estimated_recipients integer not null default 0 check (estimated_recipients >= 0),
  recipient_count integer not null default 0 check (recipient_count >= 0),
  delivered_count integer not null default 0 check (delivered_count >= 0),
  skipped_count integer not null default 0 check (skipped_count >= 0),
  failed_count integer not null default 0 check (failed_count >= 0),
  last_error text,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists notification_campaigns_created_idx
  on public.notification_campaigns (created_at desc);
create index if not exists notification_campaigns_due_idx
  on public.notification_campaigns (scheduled_at)
  where status = 'scheduled';

create table if not exists public.notification_campaign_recipients (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.notification_campaigns(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  channel text not null default 'in_app' check (channel in ('in_app', 'web_push', 'fcm')),
  status text not null default 'queued' check (status in (
    'queued', 'delivered', 'skipped', 'failed'
  )),
  delivered_at timestamptz,
  error_message text,
  created_at timestamptz not null default now(),
  unique (campaign_id, user_id, channel)
);

create index if not exists notification_recipients_campaign_idx
  on public.notification_campaign_recipients (campaign_id, status);
create index if not exists notification_recipients_user_idx
  on public.notification_campaign_recipients (user_id, created_at desc);

create table if not exists public.user_notifications (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid references public.notification_campaigns(id) on delete set null,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  body text not null,
  category text not null,
  action_url text,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  archived_at timestamptz,
  unique (campaign_id, user_id)
);

create index if not exists user_notifications_user_created_idx
  on public.user_notifications (user_id, created_at desc);
create index if not exists user_notifications_unread_idx
  on public.user_notifications (user_id, created_at desc)
  where read_at is null and archived_at is null;

create table if not exists public.notification_preferences (
  user_id uuid not null references auth.users(id) on delete cascade,
  category text not null check (category in (
    'general', 'news', 'academy', 'events', 'membership', 'polls', 'system', 'security'
  )),
  in_app_enabled boolean not null default true,
  web_push_enabled boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (user_id, category)
);

create table if not exists public.notification_templates (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(name) between 2 and 100),
  category text not null check (category in (
    'general', 'news', 'academy', 'events', 'membership', 'polls', 'system', 'security'
  )),
  title_template text not null check (char_length(title_template) between 3 and 180),
  body_template text not null check (char_length(body_template) between 1 and 5000),
  action_url text,
  is_active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Subscription records are private user-owned records. Delivery providers are
-- intentionally not activated by this migration; no private provider keys are stored here.
create table if not exists public.notification_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null check (provider in ('web_push', 'fcm')),
  endpoint text not null,
  public_key text,
  auth_secret text,
  device_label text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz,
  unique (provider, endpoint)
);

create table if not exists public.notification_audit_logs (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid references public.notification_campaigns(id) on delete set null,
  actor_id uuid references auth.users(id) on delete set null,
  action text not null check (char_length(action) between 2 and 100),
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists notification_audit_campaign_idx
  on public.notification_audit_logs (campaign_id, created_at desc);

-- RLS
alter table public.notification_campaigns enable row level security;
alter table public.notification_campaign_recipients enable row level security;
alter table public.user_notifications enable row level security;
alter table public.notification_preferences enable row level security;
alter table public.notification_templates enable row level security;
alter table public.notification_push_subscriptions enable row level security;
alter table public.notification_audit_logs enable row level security;

-- Campaign writes happen through SECURITY DEFINER RPCs after server-side role checks.
grant select on public.notification_campaigns to authenticated;
grant select on public.notification_campaign_recipients to authenticated;
grant select, update (read_at, archived_at) on public.user_notifications to authenticated;
grant select, insert, update, delete on public.notification_preferences to authenticated;
grant select on public.notification_templates to authenticated;
grant select, insert, update, delete on public.notification_push_subscriptions to authenticated;
grant select on public.notification_audit_logs to authenticated;
grant all on public.notification_campaigns to service_role;
grant all on public.notification_campaign_recipients to service_role;
grant all on public.user_notifications to service_role;
grant all on public.notification_preferences to service_role;
grant all on public.notification_templates to service_role;
grant all on public.notification_push_subscriptions to service_role;
grant all on public.notification_audit_logs to service_role;

 drop policy if exists "CNC admins read campaigns" on public.notification_campaigns;
create policy "CNC admins read campaigns" on public.notification_campaigns
  for select to authenticated using (public.cnc_is_notification_admin());

drop policy if exists "CNC admins read recipients" on public.notification_campaign_recipients;
create policy "CNC admins read recipients" on public.notification_campaign_recipients
  for select to authenticated using (public.cnc_is_notification_admin());

drop policy if exists "Users read own notifications" on public.user_notifications;
create policy "Users read own notifications" on public.user_notifications
  for select to authenticated using (user_id = (select auth.uid()));

drop policy if exists "Users update own notification state" on public.user_notifications;
create policy "Users update own notification state" on public.user_notifications
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "Users read own notification preferences" on public.notification_preferences;
create policy "Users read own notification preferences" on public.notification_preferences
  for select to authenticated using (user_id = (select auth.uid()));

drop policy if exists "Users insert own notification preferences" on public.notification_preferences;
create policy "Users insert own notification preferences" on public.notification_preferences
  for insert to authenticated with check (user_id = (select auth.uid()));

drop policy if exists "Users update own notification preferences" on public.notification_preferences;
create policy "Users update own notification preferences" on public.notification_preferences
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "Users delete own notification preferences" on public.notification_preferences;
create policy "Users delete own notification preferences" on public.notification_preferences
  for delete to authenticated using (user_id = (select auth.uid()));

drop policy if exists "Users manage own push subscriptions" on public.notification_push_subscriptions;
create policy "Users manage own push subscriptions" on public.notification_push_subscriptions
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "CNC admins read templates" on public.notification_templates;
create policy "CNC admins read templates" on public.notification_templates
  for select to authenticated using (public.cnc_is_notification_admin());

drop policy if exists "CNC super admins read notification audit" on public.notification_audit_logs;
create policy "CNC super admins read notification audit" on public.notification_audit_logs
  for select to authenticated using (
    exists (
      select 1 from public.user_roles ur
      where ur.user_id = (select auth.uid()) and ur.role::text = 'super_admin'
    )
  );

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
  v_days integer := greatest(1, least(3650, coalesce(nullif(p_filters->>'days', '')::integer, 30)));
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
      select distinct mr.applicant_id
      from public.membership_requests mr
      join public.membership_cards mc on mc.membership_request_id = mr.id
      where mr.status = 'approved'
        and mr.created_at >= now() - make_interval(days => v_days)
        and mc.status = 'active'
        and (mc.expires_at is null or mc.expires_at > now());
  elsif p_audience_type = 'students' then
    return query select distinct ce.user_id from public.course_enrollments ce;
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
    -- The authoritative governorate is membership_requests.governorate,
    -- joined through membership_cards.membership_request_id.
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

create or replace function public.cnc_preview_audience(
  p_audience_type text,
  p_audience_filters jsonb default '{}'::jsonb
)
returns bigint
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_count bigint;
begin
  if not public.cnc_is_notification_admin() then
    raise exception 'Not authorized to manage notifications' using errcode = '42501';
  end if;
  select count(distinct a.user_id) into v_count
  from public.cnc_resolve_audience_internal(p_audience_type, coalesce(p_audience_filters, '{}'::jsonb)) a;
  return coalesce(v_count, 0);
end;
$$;

revoke all on function public.cnc_preview_audience(text, jsonb) from public, anon;
grant execute on function public.cnc_preview_audience(text, jsonb) to authenticated;

create or replace function public.cnc_dispatch_campaign_internal(p_campaign_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_campaign public.notification_campaigns%rowtype;
begin
  select * into v_campaign
  from public.notification_campaigns
  where id = p_campaign_id
  for update;

  if not found then
    raise exception 'Notification campaign not found' using errcode = 'P0002';
  end if;

  if v_campaign.status in ('sent', 'cancelled') then
    return;
  end if;

  if v_campaign.scheduled_at is not null and v_campaign.scheduled_at > now() then
    return;
  end if;

  update public.notification_campaigns
    set status = 'sending', last_error = null
  where id = p_campaign_id;

  insert into public.notification_campaign_recipients (
    campaign_id, user_id, channel, status
  )
  select p_campaign_id, audience.user_id, 'in_app', 'queued'
  from public.cnc_resolve_audience_internal(
    v_campaign.audience_type,
    v_campaign.audience_filters
  ) audience
  on conflict (campaign_id, user_id, channel) do nothing;

  insert into public.user_notifications (
    campaign_id, user_id, title, body, category, action_url
  )
  select
    p_campaign_id,
    recipient.user_id,
    v_campaign.title,
    v_campaign.body,
    v_campaign.category,
    v_campaign.action_url
  from public.notification_campaign_recipients recipient
  where recipient.campaign_id = p_campaign_id
    and recipient.channel = 'in_app'
    and recipient.status = 'queued'
    and not exists (
      select 1
      from public.notification_preferences pref
      where pref.user_id = recipient.user_id
        and pref.category = v_campaign.category
        and pref.in_app_enabled = false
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
      ) then now()
      else null
    end
  where recipient.campaign_id = p_campaign_id
    and recipient.channel = 'in_app'
    and recipient.status = 'queued';

  update public.notification_campaigns
  set
    status = 'sent',
    sent_at = now(),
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

  insert into public.notification_audit_logs (campaign_id, actor_id, action, details)
  values (
    p_campaign_id,
    auth.uid(),
    'campaign_dispatched',
    jsonb_build_object('channel', 'in_app')
  );
end;
$$;

revoke all on function public.cnc_dispatch_campaign_internal(uuid) from public, anon, authenticated;

create or replace function public.cnc_create_campaign(
  p_title text,
  p_body text,
  p_category text,
  p_audience_type text,
  p_audience_filters jsonb default '{}'::jsonb,
  p_action_url text default null,
  p_scheduled_at timestamptz default null,
  p_send_now boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_count bigint;
  v_status text;
begin
  if not public.cnc_is_notification_admin() then
    raise exception 'Not authorized to manage notifications' using errcode = '42501';
  end if;

  -- Role-specific limits: super admins and content admins manage all categories;
  -- specialist editors may only send within their own module's category.
  if not exists (
    select 1 from public.user_roles ur
    where ur.user_id = (select auth.uid())
      and ur.role::text in ('super_admin', 'content_admin')
  ) then
    if p_category = 'news' and exists (
      select 1 from public.user_roles ur
      where ur.user_id = (select auth.uid()) and ur.role::text = 'news_editor'
    ) then
      if p_audience_type not in ('all_users', 'members', 'new_members', 'governorate') then
        raise exception 'News editors cannot target this audience' using errcode = '42501';
      end if;
    elsif p_category = 'events' and exists (
      select 1 from public.user_roles ur
      where ur.user_id = (select auth.uid()) and ur.role::text = 'event_manager'
    ) then
      if p_audience_type not in ('all_users', 'members', 'new_members', 'governorate') then
        raise exception 'Event managers cannot target this audience' using errcode = '42501';
      end if;
    elsif p_category = 'academy' and exists (
      select 1 from public.user_roles ur
      where ur.user_id = (select auth.uid()) and ur.role::text = 'academy_manager'
    ) then
      if p_audience_type not in ('students', 'instructors', 'specific_users') then
        raise exception 'Academy managers can target academy audiences only' using errcode = '42501';
      end if;
    else
      raise exception 'Your role cannot send this notification category' using errcode = '42501';
    end if;
  end if;

  if char_length(trim(coalesce(p_title, ''))) < 3 or char_length(p_title) > 180 then
    raise exception 'Title must be between 3 and 180 characters' using errcode = '22023';
  end if;
  if char_length(trim(coalesce(p_body, ''))) < 1 or char_length(p_body) > 5000 then
    raise exception 'Message must be between 1 and 5000 characters' using errcode = '22023';
  end if;
  if p_category not in ('general', 'news', 'academy', 'events', 'membership', 'polls', 'system', 'security') then
    raise exception 'Unsupported notification category' using errcode = '22023';
  end if;
  if p_action_url is not null and (
    p_action_url !~ '^/[A-Za-z0-9_./?=&%-]*$' or left(p_action_url, 2) = '//'
  ) then
    raise exception 'Action URL must be a safe internal path' using errcode = '22023';
  end if;
  if p_send_now and p_scheduled_at is not null then
    raise exception 'Choose either immediate sending or scheduling, not both' using errcode = '22023';
  end if;

  select count(distinct a.user_id) into v_count
  from public.cnc_resolve_audience_internal(
    p_audience_type,
    coalesce(p_audience_filters, '{}'::jsonb)
  ) a;

  v_status := case when p_send_now then 'sending'
                   when p_scheduled_at is not null then 'scheduled'
                   else 'draft' end;

  insert into public.notification_campaigns (
    title, body, category, audience_type, audience_filters,
    action_url, status, scheduled_at, estimated_recipients,
    created_by
  ) values (
    trim(p_title), trim(p_body), p_category, p_audience_type,
    coalesce(p_audience_filters, '{}'::jsonb), p_action_url,
    v_status, p_scheduled_at, v_count, auth.uid()
  ) returning id into v_id;

  if p_send_now then
    perform public.cnc_dispatch_campaign_internal(v_id);
  end if;

  insert into public.notification_audit_logs (campaign_id, actor_id, action, details)
  values (
    v_id,
    auth.uid(),
    case when p_send_now then 'campaign_created_and_sent'
         when p_scheduled_at is not null then 'campaign_scheduled'
         else 'campaign_draft_created' end,
    jsonb_build_object('audience_type', p_audience_type, 'estimated_recipients', v_count)
  );

  return v_id;
end;
$$;

revoke all on function public.cnc_create_campaign(text, text, text, text, jsonb, text, timestamptz, boolean) from public, anon;
grant execute on function public.cnc_create_campaign(text, text, text, text, jsonb, text, timestamptz, boolean) to authenticated;

create or replace function public.cnc_cancel_campaign(p_campaign_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
begin
  if not public.cnc_is_notification_admin() then
    raise exception 'Not authorized to manage notifications' using errcode = '42501';
  end if;

  update public.notification_campaigns
  set status = 'cancelled', updated_at = now()
  where id = p_campaign_id and status in ('draft', 'scheduled')
  returning status into v_status;

  if v_status is null then
    return false;
  end if;

  insert into public.notification_audit_logs (campaign_id, actor_id, action)
  values (p_campaign_id, auth.uid(), 'campaign_cancelled');

  return true;
end;
$$;

revoke all on function public.cnc_cancel_campaign(uuid) from public, anon;
grant execute on function public.cnc_cancel_campaign(uuid) to authenticated;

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
    where status = 'scheduled'
      and scheduled_at is not null
      and scheduled_at <= now()
    order by scheduled_at asc
    limit 100
  loop
    begin
      perform public.cnc_dispatch_campaign_internal(v_campaign.id);
      v_processed := v_processed + 1;
    exception when others then
      update public.notification_campaigns
      set status = 'failed', last_error = left(sqlerrm, 1000), updated_at = now()
      where id = v_campaign.id and status <> 'sent';
    end;
  end loop;
  return v_processed;
end;
$$;

revoke all on function public.cnc_dispatch_due_campaigns() from public, anon, authenticated;
grant execute on function public.cnc_dispatch_due_campaigns() to service_role;

-- Updated-at triggers reuse the project's existing trigger function.
drop trigger if exists notification_campaigns_updated on public.notification_campaigns;
create trigger notification_campaigns_updated
  before update on public.notification_campaigns
  for each row execute function public.set_updated_at();

drop trigger if exists notification_preferences_updated on public.notification_preferences;
create trigger notification_preferences_updated
  before update on public.notification_preferences
  for each row execute function public.set_updated_at();

commit;
