-- DCL Academy Billing Pro - additive migration for existing Academy schema.
-- Apply on a staging project first. Existing `courses`, `course_enrollments`,
-- `app_role`, `can_manage`, and `enroll_course` are expected to exist.

create table if not exists public.academy_course_prices (
  course_id uuid primary key references public.courses(id) on delete cascade,
  amount_iqd bigint not null default 0 check (amount_iqd >= 0),
  is_active boolean not null default true,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.academy_billing_plans (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z0-9][a-z0-9_-]{1,49}$'),
  name_ar text not null,
  name_en text not null,
  description text not null default '',
  amount_iqd bigint not null check (amount_iqd >= 0),
  interval_unit text not null check (interval_unit in ('month','year')),
  interval_count integer not null default 1 check (interval_count between 1 and 12),
  trial_days integer not null default 0 check (trial_days between 0 and 30),
  includes_all_courses boolean not null default true,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.academy_payment_orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  course_id uuid references public.courses(id) on delete restrict,
  plan_id uuid references public.academy_billing_plans(id) on delete restrict,
  provider text not null check (provider in ('qi_card','zaincash','fib','fastpay','asiacell_cash','switch','nass_wallet')),
  currency text not null default 'IQD' check (currency = 'IQD'),
  amount_iqd bigint not null check (amount_iqd > 0),
  status text not null default 'pending' check (status in ('pending','paid','failed','expired','cancelled','refunded','partially_refunded')),
  idempotency_key text not null,
  provider_request_id text not null,
  provider_payment_id text,
  checkout_url text,
  provider_status text,
  description text not null default '',
  expires_at timestamptz,
  paid_at timestamptz,
  refunded_iqd bigint not null default 0 check (refunded_iqd >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint academy_payment_order_target_check check ((course_id is not null)::int + (plan_id is not null)::int = 1),
  unique (user_id, idempotency_key),
  unique (provider, provider_request_id)
);
create unique index if not exists academy_payment_provider_payment_unique
  on public.academy_payment_orders(provider, provider_payment_id)
  where provider_payment_id is not null;
create index if not exists academy_payment_orders_user_created_idx
  on public.academy_payment_orders(user_id, created_at desc);
create index if not exists academy_payment_orders_status_created_idx
  on public.academy_payment_orders(status, created_at desc);

create table if not exists public.academy_billing_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  plan_id uuid not null references public.academy_billing_plans(id) on delete restrict,
  source_order_id uuid references public.academy_payment_orders(id) on delete set null,
  status text not null check (status in ('trialing','active','past_due','paused','canceled','expired')),
  current_period_start timestamptz not null,
  current_period_end timestamptz not null,
  cancel_at_period_end boolean not null default false,
  paused_at timestamptz,
  resumed_at timestamptz,
  includes_all_courses boolean not null default true,
  renewal_mode text not null default 'manual' check (renewal_mode = 'manual'),
  trial boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (current_period_end > current_period_start)
);
create index if not exists academy_billing_subscriptions_user_idx
  on public.academy_billing_subscriptions(user_id, status, current_period_end desc);
create unique index if not exists academy_billing_subscriptions_source_order_unique
  on public.academy_billing_subscriptions(source_order_id)
  where source_order_id is not null;

create table if not exists public.academy_billing_trials (
  user_id uuid primary key references auth.users(id) on delete cascade,
  plan_id uuid not null references public.academy_billing_plans(id) on delete restrict,
  started_at timestamptz not null default now(),
  ends_at timestamptz not null,
  created_subscription_id uuid references public.academy_billing_subscriptions(id) on delete set null
);

create table if not exists public.academy_billing_invoices (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.academy_payment_orders(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  invoice_number text not null unique,
  amount_iqd bigint not null check (amount_iqd > 0),
  currency text not null default 'IQD' check (currency = 'IQD'),
  status text not null check (status in ('paid','refunded','partially_refunded')),
  issued_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists academy_billing_invoices_user_idx
  on public.academy_billing_invoices(user_id, issued_at desc);

create table if not exists public.academy_payment_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  provider_event_id text not null,
  order_id uuid references public.academy_payment_orders(id) on delete set null,
  event_type text not null,
  payload jsonb not null default '{}'::jsonb,
  processed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (provider, provider_event_id)
);

create table if not exists public.academy_payment_refunds (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.academy_payment_orders(id) on delete restrict,
  provider_refund_id text,
  idempotency_key text not null unique,
  amount_iqd bigint not null check (amount_iqd > 0),
  reason text not null default '',
  status text not null check (status in ('pending','succeeded','failed')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

-- Updated-at trigger helper (existing projects already define set_updated_at).
drop trigger if exists academy_course_prices_updated on public.academy_course_prices;
create trigger academy_course_prices_updated before update on public.academy_course_prices
for each row execute function public.set_updated_at();
drop trigger if exists academy_billing_plans_updated on public.academy_billing_plans;
create trigger academy_billing_plans_updated before update on public.academy_billing_plans
for each row execute function public.set_updated_at();
drop trigger if exists academy_payment_orders_updated on public.academy_payment_orders;
create trigger academy_payment_orders_updated before update on public.academy_payment_orders
for each row execute function public.set_updated_at();
drop trigger if exists academy_billing_subscriptions_updated on public.academy_billing_subscriptions;
create trigger academy_billing_subscriptions_updated before update on public.academy_billing_subscriptions
for each row execute function public.set_updated_at();

-- RLS: prices/plans are readable when active; only academy managers can edit.
alter table public.academy_course_prices enable row level security;
alter table public.academy_billing_plans enable row level security;
alter table public.academy_payment_orders enable row level security;
alter table public.academy_billing_subscriptions enable row level security;
alter table public.academy_billing_trials enable row level security;
alter table public.academy_billing_invoices enable row level security;
alter table public.academy_payment_events enable row level security;
alter table public.academy_payment_refunds enable row level security;

grant select on public.academy_course_prices to anon, authenticated;
grant insert, update, delete on public.academy_course_prices to authenticated;
grant all on public.academy_course_prices to service_role;
drop policy if exists "published course prices readable" on public.academy_course_prices;
create policy "published course prices visible" on public.academy_course_prices
for select to anon, authenticated using (
  exists (select 1 from public.courses c where c.id = course_id and c.status = 'published')
);
create policy "academy managers edit course prices" on public.academy_course_prices
for all to authenticated using (public.can_manage(auth.uid(), 'academy_manager'::public.app_role))
with check (public.can_manage(auth.uid(), 'academy_manager'::public.app_role));

grant select on public.academy_billing_plans to anon, authenticated;
grant insert, update, delete on public.academy_billing_plans to authenticated;
grant all on public.academy_billing_plans to service_role;
create policy "active plans readable" on public.academy_billing_plans
for select to anon, authenticated using (is_active);
create policy "academy managers manage plans" on public.academy_billing_plans
for all to authenticated using (public.can_manage(auth.uid(), 'academy_manager'::public.app_role))
with check (public.can_manage(auth.uid(), 'academy_manager'::public.app_role));

grant select on public.academy_payment_orders to authenticated;
grant all on public.academy_payment_orders to service_role;
create policy "users read own payment orders" on public.academy_payment_orders
for select to authenticated using (user_id = auth.uid());
create policy "academy managers read payment orders" on public.academy_payment_orders
for select to authenticated using (public.can_manage(auth.uid(), 'academy_manager'::public.app_role));

grant select on public.academy_billing_subscriptions to authenticated;
grant all on public.academy_billing_subscriptions to service_role;
create policy "users read own billing subscriptions" on public.academy_billing_subscriptions
for select to authenticated using (user_id = auth.uid());
create policy "academy managers read billing subscriptions" on public.academy_billing_subscriptions
for select to authenticated using (public.can_manage(auth.uid(), 'academy_manager'::public.app_role));

grant select on public.academy_billing_trials to authenticated;
grant all on public.academy_billing_trials to service_role;
create policy "users read own trial marker" on public.academy_billing_trials
for select to authenticated using (user_id = auth.uid());

grant select on public.academy_billing_invoices to authenticated;
grant all on public.academy_billing_invoices to service_role;
create policy "users read own invoices" on public.academy_billing_invoices
for select to authenticated using (user_id = auth.uid());
create policy "academy managers read invoices" on public.academy_billing_invoices
for select to authenticated using (public.can_manage(auth.uid(), 'academy_manager'::public.app_role));

grant all on public.academy_payment_events to service_role;
grant all on public.academy_payment_refunds to service_role;
create policy "academy managers read refunds" on public.academy_payment_refunds
for select to authenticated using (public.can_manage(auth.uid(), 'academy_manager'::public.app_role));
grant select on public.academy_payment_refunds to authenticated;

-- Reserve a refund under a row lock. Pending reservations count against the
-- refundable balance, preventing concurrent admin clicks from over-refunding.
create or replace function public.academy_reserve_refund(
  _order_id uuid,
  _amount_iqd bigint,
  _reason text,
  _created_by uuid,
  _idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  order_row public.academy_payment_orders%rowtype;
  already_reserved bigint;
  remaining bigint;
  refund_id uuid;
begin
  if _amount_iqd <= 0 or _idempotency_key is null or length(_idempotency_key) < 8 then
    raise exception 'INVALID_REFUND_REQUEST';
  end if;

  select * into order_row
  from public.academy_payment_orders
  where id = _order_id
  for update;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  if order_row.status not in ('paid','partially_refunded') then
    raise exception 'ORDER_NOT_REFUNDABLE';
  end if;
  if order_row.provider = 'zaincash' and _amount_iqd <> order_row.amount_iqd - order_row.refunded_iqd then
    raise exception 'ZAINCASH_FULL_REVERSAL_ONLY';
  end if;

  select coalesce(sum(amount_iqd),0) into already_reserved
  from public.academy_payment_refunds
  where order_id = _order_id and status in ('pending','succeeded');
  remaining := order_row.amount_iqd - already_reserved;
  if _amount_iqd > remaining then raise exception 'REFUND_EXCEEDS_REMAINING_AMOUNT'; end if;

  insert into public.academy_payment_refunds(
    order_id, amount_iqd, reason, status, created_by, idempotency_key
  ) values (
    _order_id, _amount_iqd, left(coalesce(_reason,''),180), 'pending', _created_by, _idempotency_key
  ) returning id into refund_id;

  return jsonb_build_object('refund_id', refund_id, 'amount_iqd', _amount_iqd, 'status', 'pending');
end;
$$;
revoke all on function public.academy_reserve_refund(uuid,bigint,text,uuid,text) from public, anon, authenticated;
grant execute on function public.academy_reserve_refund(uuid,bigint,text,uuid,text) to service_role;

-- Complete a reserved refund atomically with the order and invoice ledger.

-- Server-side access check used by the enrollment RPC.
create or replace function public.academy_user_has_course_access(_user_id uuid, _course_id uuid)
returns boolean
language sql stable security definer set search_path = public as $$
  select
    exists (
      select 1 from public.academy_payment_orders o
      where o.user_id = _user_id and o.course_id = _course_id
        and o.status in ('paid','partially_refunded')
        and o.refunded_iqd < o.amount_iqd
    )
    or exists (
      select 1 from public.academy_billing_subscriptions s
      where s.user_id = _user_id
        and s.includes_all_courses = true
        and s.status in ('trialing','active')
        and s.current_period_end > now()
    );
$$;
revoke all on function public.academy_user_has_course_access(uuid,uuid) from public, anon, authenticated;
grant execute on function public.academy_user_has_course_access(uuid,uuid) to service_role;

create or replace function public.academy_complete_refund(
  _refund_id uuid,
  _provider_refund_id text,
  _final_status text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  refund_row public.academy_payment_refunds%rowtype;
  order_row public.academy_payment_orders%rowtype;
  total_refunded bigint;
  next_status text;
begin
  if _final_status not in ('succeeded','failed') then raise exception 'INVALID_REFUND_FINAL_STATUS'; end if;
  select * into refund_row from public.academy_payment_refunds where id = _refund_id for update;
  if not found then raise exception 'REFUND_NOT_FOUND'; end if;
  select * into order_row from public.academy_payment_orders where id = refund_row.order_id for update;

  if refund_row.status <> 'pending' then
    return jsonb_build_object('refund_id', refund_row.id, 'status', refund_row.status,
      'order_status', order_row.status, 'refunded_iqd', order_row.refunded_iqd);
  end if;

  update public.academy_payment_refunds
  set status = _final_status, provider_refund_id = nullif(_provider_refund_id,'')
  where id = refund_row.id;

  if _final_status = 'succeeded' then
    select coalesce(sum(amount_iqd),0) into total_refunded
    from public.academy_payment_refunds
    where order_id = order_row.id and status = 'succeeded';
    next_status := case when total_refunded >= order_row.amount_iqd then 'refunded' else 'partially_refunded' end;
    update public.academy_payment_orders
    set refunded_iqd = total_refunded, status = next_status
    where id = order_row.id;
    update public.academy_billing_invoices set status = next_status where order_id = order_row.id;
    if next_status = 'refunded' and order_row.plan_id is not null then
      update public.academy_billing_subscriptions
      set status = 'canceled', cancel_at_period_end = false
      where source_order_id = order_row.id;
    end if;
    if next_status = 'refunded' and order_row.course_id is not null
       and not public.academy_user_has_course_access(order_row.user_id, order_row.course_id) then
      delete from public.course_enrollments
      where user_id = order_row.user_id and course_id = order_row.course_id;
    end if;
    order_row.status := next_status;
    order_row.refunded_iqd := total_refunded;
  end if;

  return jsonb_build_object('refund_id', refund_row.id, 'status', _final_status,
    'order_status', order_row.status, 'refunded_iqd', order_row.refunded_iqd);
end;
$$;
revoke all on function public.academy_complete_refund(uuid,text,text) from public, anon, authenticated;
grant execute on function public.academy_complete_refund(uuid,text,text) to service_role;

-- One-time trial creation is atomic: the unique user marker and subscription are
-- written in one database transaction to prevent concurrent trial claims.
create or replace function public.academy_start_trial(_user_id uuid, _plan_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  plan_row public.academy_billing_plans%rowtype;
  start_time timestamptz := now();
  end_time timestamptz;
  subscription_id uuid;
begin
  select * into plan_row
  from public.academy_billing_plans
  where id = _plan_id and is_active = true;
  if not found or plan_row.trial_days < 1 then
    raise exception 'TRIAL_NOT_AVAILABLE';
  end if;

  if exists (
    select 1 from public.academy_billing_subscriptions
    where user_id = _user_id and status in ('active','trialing')
      and current_period_end > start_time
  ) then
    raise exception 'ACTIVE_SUBSCRIPTION_EXISTS';
  end if;

  end_time := start_time + make_interval(days => plan_row.trial_days);

  insert into public.academy_billing_trials(user_id, plan_id, ends_at)
  values (_user_id, _plan_id, end_time);

  insert into public.academy_billing_subscriptions(
    user_id, plan_id, status, current_period_start, current_period_end,
    includes_all_courses, renewal_mode, trial
  ) values (
    _user_id, _plan_id, 'trialing', start_time, end_time,
    plan_row.includes_all_courses, 'manual', true
  ) returning id into subscription_id;

  update public.academy_billing_trials
  set created_subscription_id = subscription_id
  where user_id = _user_id;

  return jsonb_build_object(
    'subscription_id', subscription_id,
    'status', 'trialing',
    'ends_at', end_time
  );
end;
$$;
revoke all on function public.academy_start_trial(uuid,uuid) from public, anon, authenticated;
grant execute on function public.academy_start_trial(uuid,uuid) to service_role;

-- Reassert the existing DCL security hardening: authenticated clients may read
-- their enrollment, but only trusted RPCs/server-side code can create or update it.
revoke insert, update on public.course_enrollments from authenticated;
drop policy if exists "own enrollment insert" on public.course_enrollments;
drop policy if exists "own enrollment update" on public.course_enrollments;

-- Preserve the existing DCL enrollment behavior while blocking unpaid paid-course enrollment.
create or replace function public.enroll_course(_course_id uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  eid uuid;
  price_iqd bigint;
  price_active boolean;
begin
  if uid is null then raise exception 'You must be signed in to enrol'; end if;
  if not exists (select 1 from public.courses where id = _course_id and status = 'published') then
    raise exception 'This course is not available';
  end if;

  select amount_iqd, is_active into price_iqd, price_active
  from public.academy_course_prices
  where course_id = _course_id;

  if found and not coalesce(price_active, false) then
    raise exception 'Course registration is temporarily unavailable';
  end if;

  if coalesce(price_iqd, 0) > 0
     and not public.academy_user_has_course_access(uid, _course_id)
     and not public.can_manage(uid, 'academy_manager'::public.app_role) then
    raise exception 'Payment required before enrolling in this course';
  end if;

  insert into public.course_enrollments(user_id, course_id, status)
  values (uid, _course_id, 'enrolled')
  on conflict (user_id, course_id) do update set updated_at = now()
  returning id into eid;
  return eid;
end;
$$;

revoke all on function public.enroll_course(uuid) from public, anon;
grant execute on function public.enroll_course(uuid) to authenticated, service_role;

comment on table public.academy_payment_orders is 'Server-written payment order ledger for DCL Academy; never mark paid from browser redirects.';
comment on table public.academy_payment_events is 'Webhook idempotency and audit ledger; service-role only.';
comment on column public.academy_billing_subscriptions.renewal_mode is 'Manual only until a provider explicitly contracts and enables recurring charges.';
