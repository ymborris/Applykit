-- ApplyKit payment and purchase management.
-- Sandbox mode is a local/test adapter only. It never collects card data or makes
-- a real charge. Trusted fulfillment and ledger changes run only through the
-- service role; browsers can read their own records but cannot grant credits.

alter table public.purchases add column if not exists provider text;
alter table public.purchases add column if not exists checkout_session_id text;
alter table public.purchases add column if not exists updated_at timestamptz not null default now();
alter table public.purchases add column if not exists fulfilled_at timestamptz;
create unique index if not exists purchases_checkout_session_idx
  on public.purchases(checkout_session_id) where checkout_session_id is not null;

alter table public.credit_products add column if not exists is_sandbox boolean not null default false;
alter table public.credit_products add column if not exists product_type text not null default 'credits';
alter table public.credit_products add column if not exists pass_type text;
alter table public.credit_products add column if not exists interval_days integer;

-- Entitlement products have zero credits; credit products still require a
-- positive quantity through the fulfillment function and product checks.
alter table public.credit_products drop constraint if exists credit_products_credit_quantity_check;
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.credit_products'::regclass
      and conname = 'credit_products_credit_quantity_check'
  ) then
    alter table public.credit_products
      add constraint credit_products_credit_quantity_check check (credit_quantity >= 0);
  end if;
end;
$$;

alter table public.entitlements add column if not exists purchase_id uuid references public.purchases(id) on delete set null;

create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  purchase_id uuid references public.purchases(id) on delete set null,
  provider text not null,
  provider_subscription_id text not null,
  pass_type text,
  status text not null,
  current_period_start timestamptz,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (provider, provider_subscription_id)
);
create index if not exists subscriptions_user_idx on public.subscriptions(user_id, created_at desc);
create index if not exists subscriptions_purchase_idx on public.subscriptions(purchase_id) where purchase_id is not null;

-- The event ID is scoped by provider. The optional subscription reference lets
-- us reject reuse of an event ID for a different purchase or subscription.
create table if not exists public.payment_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  provider_event_id text not null,
  event_type text not null,
  purchase_id uuid references public.purchases(id) on delete set null,
  provider_subscription_id text,
  payload jsonb not null default '{}'::jsonb,
  received_at timestamptz not null default now(),
  unique (provider, provider_event_id)
);

alter table public.payment_events enable row level security;
revoke all on table public.payment_events from anon, authenticated;
grant all on table public.payment_events to service_role;

alter table public.subscriptions enable row level security;
revoke all on table public.subscriptions from anon, authenticated;
grant select on table public.subscriptions to authenticated;
grant all on table public.subscriptions to service_role;
drop policy if exists "subscriptions_select_own" on public.subscriptions;
create policy "subscriptions_select_own" on public.subscriptions
for select to authenticated
using (auth.uid() = user_id or public.is_admin());

-- Sandbox products are test data and are hidden from ordinary catalog reads.
drop policy if exists "products_public_read" on public.credit_products;
create policy "products_public_read" on public.credit_products
for select to anon, authenticated
using ((active and not is_sandbox) or public.is_admin());

-- Zero-price sandbox catalog entries. No live provider price IDs are used.
insert into public.credit_products (
  sku, credit_quantity, price, currency, active, provider_price_id, is_sandbox,
  product_type, pass_type, interval_days
) values
  ('sandbox_photo_credit', 1, 0.00, 'USD', true, 'sandbox_photo_credit', true, 'credits', null, null),
  ('sandbox_credits_4', 4, 0.00, 'USD', true, 'sandbox_credits_4', true, 'credits', null, null),
  ('sandbox_job_search_pass', 0, 0.00, 'USD', true, 'sandbox_job_search_pass', true, 'entitlement', 'job-search-pass', 30)
on conflict (sku) do nothing;

-- Create a pending sandbox checkout atomically. The idempotency key is namespaced
-- by the authenticated user and product in the API route.
create or replace function public.create_sandbox_checkout(
  p_user_id uuid,
  p_sku text,
  p_idempotency_key text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_product public.credit_products%rowtype;
  v_purchase_id uuid;
begin
  select * into v_product from public.credit_products
  where sku = p_sku and active and is_sandbox;
  if not found then
    raise exception 'sandbox product not found';
  end if;

  insert into public.purchases (
    user_id, sku, amount, currency, status, provider, checkout_session_id, idempotency_key
  ) values (
    p_user_id, v_product.sku, v_product.price, v_product.currency, 'pending', 'sandbox',
    gen_random_uuid()::text, p_idempotency_key
  ) on conflict (idempotency_key) do nothing
  returning id into v_purchase_id;

  if v_purchase_id is null then
    select id into v_purchase_id from public.purchases
    where idempotency_key = p_idempotency_key;
    if not found then
      raise exception 'checkout idempotency key could not be resolved';
    end if;
    -- Never return another user's or product's purchase for a reused key.
    if not exists (
      select 1 from public.purchases
      where id = v_purchase_id and user_id = p_user_id and sku = p_sku
    ) then
      raise exception 'checkout idempotency key belongs to another purchase';
    end if;
  end if;
  return v_purchase_id;
end;
$$;

revoke all on function public.create_sandbox_checkout(uuid, text, text) from public, anon, authenticated;
grant execute on function public.create_sandbox_checkout(uuid, text, text) to service_role;

-- Atomically record a verified provider event and fulfill a purchase once.
-- Credit and entitlement fulfillment are both based on the server-side product
-- row, never on amounts or roles supplied by the browser.
create or replace function public.fulfill_purchase(
  p_purchase_id uuid,
  p_provider text,
  p_provider_event_id text,
  p_status text default 'paid',
  p_provider_customer_id text default null,
  p_provider_reference_id text default null,
  p_payload jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_purchase public.purchases%rowtype;
  v_product public.credit_products%rowtype;
  v_event public.payment_events%rowtype;
  v_start timestamptz;
  v_end timestamptz;
begin
  if p_status not in ('paid', 'failed', 'cancelled', 'refunded') then
    raise exception 'unsupported purchase status';
  end if;
  if p_provider is null or btrim(p_provider) = '' or p_provider_event_id is null or btrim(p_provider_event_id) = '' then
    raise exception 'provider and event ID are required';
  end if;

  select * into v_purchase from public.purchases where id = p_purchase_id for update;
  if not found then
    raise exception 'purchase not found';
  end if;
  if v_purchase.provider is not null and v_purchase.provider <> p_provider then
    raise exception 'purchase provider mismatch';
  end if;

  select * into v_event from public.payment_events
  where provider = p_provider and provider_event_id = p_provider_event_id;
  if found then
    if v_event.purchase_id is distinct from p_purchase_id or v_event.provider_subscription_id is not null then
      raise exception 'provider event ID belongs to another record';
    end if;
    return p_purchase_id;
  end if;

  insert into public.payment_events (
    provider, provider_event_id, event_type, purchase_id, payload
  ) values (
    p_provider, p_provider_event_id, 'purchase.' || p_status, p_purchase_id, p_payload
  );

  -- A cancelled/refunded purchase cannot be resurrected by a late event.
  if v_purchase.status in ('refunded', 'cancelled') then
    return p_purchase_id;
  end if;

  if p_status = 'paid' then
    if v_purchase.status <> 'paid' then
      select * into v_product from public.credit_products where sku = v_purchase.sku;
      if not found then
        raise exception 'purchase product not found';
      end if;

      if v_product.product_type = 'credits' then
        if v_product.credit_quantity > 0 then
          perform public.apply_credit_entry(
            v_purchase.user_id,
            v_product.credit_quantity,
            'purchase',
            'purchase',
            v_purchase.id::text,
            'purchase_paid:' || v_purchase.id::text
          );
        end if;
      elsif v_product.product_type = 'entitlement' then
        v_start := now();
        v_end := case
          when v_product.interval_days is not null then v_start + (v_product.interval_days * interval '1 day')
          else null
        end;
        insert into public.entitlements (
          user_id, product_pass_type, starts_at, ends_at, status, purchase_id
        ) values (
          v_purchase.user_id, coalesce(v_product.pass_type, v_product.sku), v_start, v_end, 'active', v_purchase.id
        );
        if v_product.interval_days is not null then
          insert into public.subscriptions (
            user_id, purchase_id, provider, provider_subscription_id, pass_type, status,
            current_period_start, current_period_end, cancel_at_period_end
          ) values (
            v_purchase.user_id, v_purchase.id, p_provider, 'purchase:' || v_purchase.id::text,
            coalesce(v_product.pass_type, v_product.sku), 'active', v_start, v_end, false
          ) on conflict (provider, provider_subscription_id) do update set
            purchase_id = excluded.purchase_id,
            pass_type = excluded.pass_type,
            status = 'active',
            current_period_start = excluded.current_period_start,
            current_period_end = excluded.current_period_end,
            cancel_at_period_end = false,
            updated_at = now();
        end if;
      else
        raise exception 'unsupported product type';
      end if;

      update public.purchases
      set status = 'paid', provider = p_provider,
          provider_customer_id = coalesce(p_provider_customer_id, provider_customer_id),
          provider_reference_id = coalesce(p_provider_reference_id, provider_reference_id),
          fulfilled_at = now(), updated_at = now()
      where id = p_purchase_id;
    end if;
  elsif p_status = 'refunded' then
    if v_purchase.status = 'paid' then
      select * into v_product from public.credit_products where sku = v_purchase.sku;
      if not found then
        raise exception 'purchase product not found';
      end if;
      if v_product.product_type = 'credits' then
        if v_product.credit_quantity > 0 then
          perform public.apply_credit_entry(
            v_purchase.user_id,
            -v_product.credit_quantity,
            'refund',
            'purchase',
            v_purchase.id::text,
            'purchase_refunded:' || v_purchase.id::text
          );
        end if;
      elsif v_product.product_type = 'entitlement' then
        update public.entitlements set status = 'refunded'
        where purchase_id = v_purchase.id and status = 'active';
        update public.subscriptions set status = 'refunded', cancel_at_period_end = true, updated_at = now()
        where purchase_id = v_purchase.id;
      else
        raise exception 'unsupported product type';
      end if;
    elsif v_purchase.status <> 'refunded' then
      raise exception 'only paid purchases can be refunded';
    end if;
    update public.purchases set status = 'refunded', updated_at = now() where id = p_purchase_id;
  else
    -- A late failure/cancellation must not downgrade an already paid purchase.
    if v_purchase.status <> 'paid' then
      update public.purchases set status = p_status, updated_at = now() where id = p_purchase_id;
    end if;
  end if;

  return p_purchase_id;
end;
$$;

revoke all on function public.fulfill_purchase(uuid, text, text, text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.fulfill_purchase(uuid, text, text, text, text, text, jsonb) to service_role;

-- Subscription events use the same atomic event-record pattern. Cancellation or
-- refund also closes the related sandbox entitlement when it has a purchase link.
create or replace function public.record_subscription_event(
  p_user_id uuid,
  p_provider text,
  p_provider_event_id text,
  p_event_type text,
  p_provider_subscription_id text,
  p_status text,
  p_current_period_start timestamptz default null,
  p_current_period_end timestamptz default null,
  p_cancel_at_period_end boolean default false,
  p_pass_type text default null,
  p_purchase_id uuid default null,
  p_payload jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_event public.payment_events%rowtype;
  v_subscription public.subscriptions%rowtype;
begin
  if p_provider is null or btrim(p_provider) = '' or p_provider_event_id is null or btrim(p_provider_event_id) = '' then
    raise exception 'provider and event ID are required';
  end if;

  select * into v_event from public.payment_events
  where provider = p_provider and provider_event_id = p_provider_event_id;
  if found then
    if v_event.purchase_id is not null or v_event.provider_subscription_id is distinct from p_provider_subscription_id then
      raise exception 'provider event ID belongs to another record';
    end if;
    return;
  end if;

  insert into public.payment_events (
    provider, provider_event_id, event_type, provider_subscription_id, payload
  ) values (
    p_provider, p_provider_event_id, p_event_type, p_provider_subscription_id, p_payload
  );

  insert into public.subscriptions (
    user_id, purchase_id, provider, provider_subscription_id, pass_type, status,
    current_period_start, current_period_end, cancel_at_period_end, updated_at
  ) values (
    p_user_id, p_purchase_id, p_provider, p_provider_subscription_id, p_pass_type, p_status,
    p_current_period_start, p_current_period_end, p_cancel_at_period_end, now()
  ) on conflict (provider, provider_subscription_id) do update set
    user_id = excluded.user_id,
    purchase_id = coalesce(excluded.purchase_id, subscriptions.purchase_id),
    pass_type = coalesce(excluded.pass_type, subscriptions.pass_type),
    status = excluded.status,
    current_period_start = excluded.current_period_start,
    current_period_end = excluded.current_period_end,
    cancel_at_period_end = excluded.cancel_at_period_end,
    updated_at = now()
  returning * into v_subscription;

  if p_status in ('cancelled', 'refunded', 'expired') then
    if v_subscription.purchase_id is not null then
      update public.entitlements set status = p_status
      where purchase_id = v_subscription.purchase_id and status = 'active';
    elsif coalesce(p_pass_type, v_subscription.pass_type) is not null then
      -- Provider events without an internal purchase link can still close the
      -- matching user/pass entitlement without touching ordinary credits.
      update public.entitlements set status = p_status
      where user_id = p_user_id
        and product_pass_type = coalesce(p_pass_type, v_subscription.pass_type)
        and status = 'active';
    end if;
  end if;
end;
$$;

revoke all on function public.record_subscription_event(uuid, text, text, text, text, text, timestamptz, timestamptz, boolean, text, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.record_subscription_event(uuid, text, text, text, text, text, timestamptz, timestamptz, boolean, text, uuid, jsonb) to service_role;
