-- ApplyKit pricing, immutable order snapshots, download authorization, and
-- verified fulfillment. This migration is additive and never enables a live
-- paid product by itself. Price anchors remain inactive until separately approved.

alter table public.credit_products add column if not exists name text;
alter table public.credit_products add column if not exists sort_order integer not null default 100;
alter table public.credit_products add column if not exists catalog_status text not null default 'draft';
alter table public.credit_products add column if not exists approved_at timestamptz;
alter table public.credit_products add column if not exists approved_by uuid references auth.users(id);
alter table public.credit_products add column if not exists updated_at timestamptz not null default now();

-- The snapshot is written when checkout is created. Later catalog edits cannot
-- change the credits, pass duration, or price attached to an existing order.
alter table public.purchases add column if not exists product_snapshot jsonb not null default '{}'::jsonb;

-- Preserve the terms available at migration time for legacy zero-price sandbox
-- orders. Never invent a snapshot for a PayPal order or for a mismatched amount.
-- Such rows remain empty and require manual reconciliation instead of using a
-- later-edited catalog row as though it were the original order.
update public.purchases as purchase
set product_snapshot = jsonb_build_object(
  'sku', product.sku,
  'name', coalesce(product.name, product.sku),
  'product_type', product.product_type,
  'credit_quantity', product.credit_quantity,
  'interval_days', product.interval_days,
  'pass_type', product.pass_type,
  'price', product.price,
  'currency', product.currency
)
from public.credit_products as product
where purchase.sku = product.sku
  and purchase.product_snapshot = '{}'::jsonb
  and (purchase.provider is null or purchase.provider in ('sandbox', 'paypal:sandbox'))
  and product.is_sandbox
  and product.price = 0
  and purchase.amount = 0
  and purchase.currency = product.currency;

alter table public.payment_events add column if not exists verification_status text not null default 'unverified';
alter table public.payment_events add column if not exists verification_provider text;
alter table public.payment_events add column if not exists verified_at timestamptz;

alter table public.downloads add column if not exists status text not null default 'reserved';
alter table public.downloads add column if not exists authorization_type text not null default 'credit';
alter table public.downloads add column if not exists idempotency_key text;
alter table public.downloads add column if not exists released_at timestamptz;
alter table public.downloads add column if not exists consumed_at timestamptz;
-- Rows that existed before this migration predate reservation tracking. Mark
-- them consumed so an old row can never be released or charged a second time.
update public.downloads
set status = 'consumed', consumed_at = coalesce(consumed_at, created_at)
where consumed_at is null and idempotency_key is null;
create unique index if not exists downloads_idempotency_idx
  on public.downloads(idempotency_key) where idempotency_key is not null;
create index if not exists downloads_user_status_idx on public.downloads(user_id, status, created_at desc);

-- Keep the existing sandbox rows useful while giving every row a stable label.
update public.credit_products
set name = coalesce(name, sku), catalog_status = 'sandbox'
where is_sandbox and (name is null or catalog_status = 'draft');

-- Pricing v2 anchors are deliberately inactive. They are data for the founder's
-- later approval, not a live catalog and not authorization to charge customers.
insert into public.credit_products (
  sku, credit_quantity, price, currency, active, provider_price_id, is_sandbox,
  product_type, pass_type, interval_days, name, sort_order, catalog_status
) values
  ('credits_single', 1, 2.99, 'USD', false, null, false, 'credits', null, null, 'Single photo credit', 10, 'price_anchor'),
  ('credits_starter', 5, 4.99, 'USD', false, null, false, 'credits', null, null, 'Starter credit pack', 20, 'price_anchor'),
  ('credits_creator', 20, 14.99, 'USD', false, null, false, 'credits', null, null, 'Creator credit pack', 30, 'price_anchor'),
  ('job_search_pass_30d', 0, 7.99, 'USD', false, null, false, 'entitlement', 'job-search-pass', 30, 'Job Search Pass — 30 days', 40, 'price_anchor'),
  ('pdf_image_plus_monthly', 0, 4.99, 'USD', false, null, false, 'entitlement', 'pdf-image-plus', 30, 'PDF/Image Plus — monthly anchor', 90, 'price_anchor'),
  ('pdf_image_plus_yearly', 0, 39.00, 'USD', false, null, false, 'entitlement', 'pdf-image-plus', 365, 'PDF/Image Plus — yearly anchor', 91, 'price_anchor'),
  ('seller_pro_monthly', 0, 12.99, 'USD', false, null, false, 'entitlement', 'seller-pro', 30, 'Seller Pro — monthly anchor', 92, 'price_anchor'),
  ('seller_pro_yearly', 0, 99.00, 'USD', false, null, false, 'entitlement', 'seller-pro', 365, 'Seller Pro — yearly anchor', 93, 'price_anchor')
on conflict (sku) do update set
  name = excluded.name,
  sort_order = excluded.sort_order,
  catalog_status = 'price_anchor',
  active = false,
  is_sandbox = false,
  provider_price_id = null,
  approved_at = null,
  approved_by = null,
  updated_at = now()
where credit_products.catalog_status in ('draft', 'price_anchor');

-- Harden the shared ledger helper as part of this migration as well. A reused
-- idempotency key must describe the same user and operation, never just return
-- another operation's resulting balance.
create or replace function public.apply_credit_entry(
  p_user_id uuid,
  p_delta integer,
  p_entry_type text,
  p_reference_type text default null,
  p_reference_id text default null,
  p_idempotency_key text default null
)
returns integer
language plpgsql security definer set search_path = public
as $$
declare
  v_balance integer;
  v_existing integer;
  v_existing_user uuid;
  v_existing_delta integer;
  v_existing_type text;
  v_existing_reference_type text;
  v_existing_reference_id text;
begin
  if p_delta = 0 then
    raise exception 'delta must not be zero';
  end if;
  if p_idempotency_key is not null then
    -- Serialize retries of the same operation before reading the ledger. Without
    -- this lock, two transactions can both observe no row and one then fails on
    -- the unique idempotency index instead of returning the existing result.
    perform pg_advisory_xact_lock(hashtext('applykit:credit-entry'), hashtext(p_idempotency_key));
    select user_id, delta, resulting_balance, entry_type, reference_type, reference_id
    into v_existing_user, v_existing_delta, v_existing, v_existing_type,
      v_existing_reference_type, v_existing_reference_id
    from public.credit_ledger where idempotency_key = p_idempotency_key;
    if found then
      if v_existing_user is distinct from p_user_id
        or v_existing_delta is distinct from p_delta
        or v_existing_type is distinct from p_entry_type
        or v_existing_reference_type is distinct from p_reference_type
        or v_existing_reference_id is distinct from p_reference_id then
        raise exception 'credit idempotency key belongs to a different operation';
      end if;
      return v_existing;
    end if;
  end if;
  insert into public.credit_balances(user_id) values (p_user_id) on conflict (user_id) do nothing;
  select current_balance into v_balance from public.credit_balances where user_id = p_user_id for update;
  if v_balance + p_delta < 0 then
    raise exception 'insufficient credit balance';
  end if;
  insert into public.credit_ledger(user_id, delta, resulting_balance, entry_type, reference_type, reference_id, idempotency_key)
  values (p_user_id, p_delta, v_balance + p_delta, p_entry_type, p_reference_type, p_reference_id, p_idempotency_key);
  update public.credit_balances set current_balance = v_balance + p_delta, updated_at = now() where user_id = p_user_id;
  return v_balance + p_delta;
end;
$$;

revoke all on function public.apply_credit_entry(uuid, integer, text, text, text, text) from public, anon, authenticated;
grant execute on function public.apply_credit_entry(uuid, integer, text, text, text, text) to service_role;

-- A paid checkout requires an explicitly approved catalog row. Sandbox rows are
-- unaffected and remain zero-price test data.
create or replace function public.create_provider_checkout(
  p_purchase_id uuid,
  p_user_id uuid,
  p_sku text,
  p_idempotency_key text,
  p_provider text,
  p_paid_catalog boolean
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_product public.credit_products%rowtype;
  v_purchase_id uuid;
  v_snapshot jsonb;
begin
  if p_provider not in ('sandbox', 'paypal:sandbox', 'paypal:live') then
    raise exception 'unsupported provider';
  end if;
  if p_idempotency_key is null or btrim(p_idempotency_key) = '' then
    raise exception 'idempotency key is required';
  end if;
  perform pg_advisory_xact_lock(hashtext('applykit:provider-checkout'), hashtext(p_idempotency_key));

  select * into v_product from public.credit_products
  where sku = p_sku and active;
  if not found then
    raise exception 'product not found';
  end if;
  if p_paid_catalog then
    -- Paid catalog rows must never be attached to the mock provider. Otherwise
    -- a mock capture could fulfill a positive-price purchase without a provider
    -- event. PayPal sandbox REST remains a separate, explicit provider mode.
    if p_provider = 'sandbox' then
      raise exception 'paid catalog products require a PayPal provider';
    end if;
    if v_product.is_sandbox or v_product.price <= 0 then
      raise exception 'a positive-price provider product is required';
    end if;
    if v_product.catalog_status <> 'approved' or v_product.approved_at is null or v_product.approved_by is null then
      raise exception 'paid product catalog approval is required';
    end if;
  elsif p_provider = 'paypal:live' or not v_product.is_sandbox or v_product.price <> 0 then
    raise exception 'sandbox product not found';
  end if;

  v_snapshot := jsonb_build_object(
    'sku', v_product.sku,
    'name', coalesce(v_product.name, v_product.sku),
    'product_type', v_product.product_type,
    'credit_quantity', v_product.credit_quantity,
    'interval_days', v_product.interval_days,
    'pass_type', v_product.pass_type,
    'price', v_product.price,
    'currency', v_product.currency
  );

  insert into public.purchases (
    id, user_id, sku, amount, currency, status, provider, idempotency_key, product_snapshot
  ) values (
    p_purchase_id, p_user_id, v_product.sku, v_product.price, v_product.currency,
    'pending', p_provider, p_idempotency_key, v_snapshot
  ) on conflict (idempotency_key) do nothing
  returning id into v_purchase_id;

  if v_purchase_id is null then
    select id into v_purchase_id from public.purchases
    where idempotency_key = p_idempotency_key;
    if not found then
      raise exception 'checkout idempotency key could not be resolved';
    end if;
    if not exists (
      select 1 from public.purchases
      where id = v_purchase_id and user_id = p_user_id and sku = p_sku
        and provider = p_provider
    ) then
      raise exception 'checkout idempotency key belongs to another purchase';
    end if;
  end if;
  return v_purchase_id;
end;
$$;

revoke all on function public.create_provider_checkout(uuid, uuid, text, text, text, boolean) from public, anon, authenticated;
grant execute on function public.create_provider_checkout(uuid, uuid, text, text, text, boolean) to service_role;

-- The original sandbox checkout also writes an immutable order snapshot.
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
  v_snapshot jsonb;
begin
  if p_idempotency_key is null or btrim(p_idempotency_key) = '' then
    raise exception 'idempotency key is required';
  end if;
  perform pg_advisory_xact_lock(hashtext('applykit:sandbox-checkout'), hashtext(p_idempotency_key));
  select * into v_product from public.credit_products
  where sku = p_sku and active and is_sandbox;
  if not found or v_product.price <> 0 then
    raise exception 'sandbox product not found';
  end if;
  v_snapshot := jsonb_build_object(
    'sku', v_product.sku,
    'name', coalesce(v_product.name, v_product.sku),
    'product_type', v_product.product_type,
    'credit_quantity', v_product.credit_quantity,
    'interval_days', v_product.interval_days,
    'pass_type', v_product.pass_type,
    'price', v_product.price,
    'currency', v_product.currency
  );
  insert into public.purchases (
    user_id, sku, amount, currency, status, provider, checkout_session_id, idempotency_key, product_snapshot
  ) values (
    p_user_id, v_product.sku, v_product.price, v_product.currency, 'pending', 'sandbox',
    gen_random_uuid()::text, p_idempotency_key, v_snapshot
  ) on conflict (idempotency_key) do nothing
  returning id into v_purchase_id;
  if v_purchase_id is null then
    select id into v_purchase_id from public.purchases where idempotency_key = p_idempotency_key;
    if not found then raise exception 'checkout idempotency key could not be resolved'; end if;
    if not exists (
      select 1 from public.purchases
      where id = v_purchase_id and user_id = p_user_id and sku = p_sku
        and provider = 'sandbox'
    ) then
      raise exception 'checkout idempotency key belongs to another purchase';
    end if;
  end if;
  return v_purchase_id;
end;
$$;

revoke all on function public.create_sandbox_checkout(uuid, text, text) from public, anon, authenticated;
grant execute on function public.create_sandbox_checkout(uuid, text, text) to service_role;

-- Capture identifiers are evidence, not a license to replace an earlier
-- identifier. Keep retries idempotent but reject conflicting provider data.
create or replace function public.record_provider_capture(
  p_purchase_id uuid,
  p_user_id uuid,
  p_provider text,
  p_capture_id text default null,
  p_provider_reference_id text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_purchase public.purchases%rowtype;
begin
  select * into v_purchase from public.purchases where id = p_purchase_id for update;
  if not found or v_purchase.user_id is distinct from p_user_id then
    raise exception 'purchase not found';
  end if;
  if v_purchase.provider is distinct from p_provider then
    raise exception 'purchase provider mismatch';
  end if;
  if p_capture_id is not null and v_purchase.provider_capture_id is not null
    and v_purchase.provider_capture_id <> p_capture_id then
    raise exception 'provider capture ID mismatch';
  end if;
  if p_provider_reference_id is not null and v_purchase.provider_reference_id is not null
    and v_purchase.provider_reference_id <> p_provider_reference_id then
    raise exception 'provider reference ID mismatch';
  end if;
  update public.purchases
  set provider_capture_id = coalesce(p_capture_id, provider_capture_id),
      provider_reference_id = coalesce(p_provider_reference_id, provider_reference_id),
      updated_at = now()
  where id = p_purchase_id;
  return p_purchase_id;
end;
$$;

revoke all on function public.record_provider_capture(uuid, uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.record_provider_capture(uuid, uuid, text, text, text) to service_role;

-- The legacy function remains in the migration history for existing databases,
-- but no application role may execute it after this migration. All new routes
-- use the verified function below or the narrowly scoped cancellation function.
revoke all on function public.fulfill_purchase(uuid, text, text, text, text, text, jsonb) from service_role;

create or replace function public.fulfill_purchase_verified(
  p_purchase_id uuid,
  p_provider text,
  p_provider_event_id text,
  p_status text default 'paid',
  p_provider_customer_id text default null,
  p_provider_reference_id text default null,
  p_payload jsonb default '{}'::jsonb,
  p_verification jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_purchase public.purchases%rowtype;
  v_event public.payment_events%rowtype;
  v_existing_entitlement public.entitlements%rowtype;
  v_start timestamptz;
  v_end timestamptz;
  v_product_type text;
  v_credit_quantity integer;
  v_interval_days integer;
  v_pass_type text;
begin
  if p_status not in ('paid', 'failed', 'cancelled', 'refunded') then
    raise exception 'unsupported purchase status';
  end if;
  if p_provider is null or btrim(p_provider) = '' or p_provider_event_id is null or btrim(p_provider_event_id) = '' then
    raise exception 'provider and event ID are required';
  end if;
  if p_verification is null or coalesce(p_verification->>'status', '') <> 'verified' then
    raise exception 'a verified provider event is required';
  end if;
  if coalesce(p_verification->>'provider', '') <> p_provider then
    raise exception 'verification provider mismatch';
  end if;
  if coalesce(p_verification->>'event_id', '') <> p_provider_event_id then
    raise exception 'verification event ID mismatch';
  end if;
  -- Only a native PayPal webhook can fulfill a live record. Mock capture and
  -- refund methods are restricted to the two explicit sandbox record providers.
  if p_provider = 'paypal:live'
    and coalesce(p_verification->>'method', '') <> 'paypal_native_webhook' then
    raise exception 'live fulfillment requires a verified PayPal webhook';
  end if;
  if coalesce(p_verification->>'method', '') = 'paypal_native_webhook'
    and p_provider not like 'paypal:%' then
    raise exception 'PayPal webhook provider mismatch';
  end if;
  if coalesce(p_verification->>'method', '') in ('mock_capture', 'mock_refund')
    and p_provider not in ('sandbox', 'paypal:sandbox') then
    raise exception 'mock fulfillment is sandbox-only';
  end if;
  if coalesce(p_verification->>'method', '') = 'hmac_webhook'
    and p_provider <> 'sandbox' then
    raise exception 'HMAC fulfillment is sandbox-only';
  end if;
  if coalesce(p_verification->>'method', '') not in
    ('paypal_native_webhook', 'mock_capture', 'mock_refund', 'hmac_webhook') then
    raise exception 'unsupported verification method';
  end if;
  if p_provider like 'paypal:live'
    and p_status = 'refunded'
    and coalesce(p_verification->>'method', '') <> 'paypal_native_webhook' then
    raise exception 'live refunds require a verified PayPal webhook';
  end if;

  select * into v_purchase from public.purchases where id = p_purchase_id for update;
  if not found then raise exception 'purchase not found'; end if;
  if v_purchase.provider is not null and v_purchase.provider <> p_provider then
    raise exception 'purchase provider mismatch';
  end if;
  if coalesce(p_verification->>'method', '') in ('mock_capture', 'mock_refund', 'hmac_webhook')
    and v_purchase.amount <> 0 then
    raise exception 'mock fulfillment requires a zero-price sandbox purchase';
  end if;

  select * into v_event from public.payment_events
  where provider = p_provider and provider_event_id = p_provider_event_id;
  if found then
    if v_event.purchase_id is distinct from p_purchase_id
      or v_event.provider_subscription_id is not null
      or v_event.verification_status <> 'verified'
      or v_event.verification_provider is distinct from coalesce(p_verification->>'method', p_provider)
      or v_event.event_type is distinct from 'purchase.' || p_status then
      raise exception 'provider event ID belongs to another record, status, or unverified event';
    end if;
    -- An exact provider retry is idempotent, including after a later terminal
    -- state. A new event on a terminal purchase is never silently acknowledged.
    return p_purchase_id;
  end if;

  if v_purchase.status not in ('pending', 'paid') then
    raise exception 'purchase is in a terminal state; manual reconciliation required';
  end if;
  if v_purchase.status = 'paid' and p_status in ('failed', 'cancelled') then
    raise exception 'a paid purchase cannot be downgraded by a late event';
  end if;
  if v_purchase.status = 'pending' and p_status = 'refunded' then
    raise exception 'only paid purchases can be refunded';
  end if;

  insert into public.payment_events (
    provider, provider_event_id, event_type, purchase_id, payload,
    verification_status, verification_provider, verified_at
  ) values (
    p_provider, p_provider_event_id, 'purchase.' || p_status, p_purchase_id, coalesce(p_payload, '{}'::jsonb),
    'verified', coalesce(p_verification->>'method', p_provider), now()
  );

  -- Resolve terms once for both fulfillment and refund. A present snapshot is
  -- authoritative, including explicit null interval/pass values. Empty legacy
  -- snapshots require manual reconciliation; never substitute editable current
  -- catalog terms. Plain failure/cancellation events do not need product terms.
  if (p_status = 'paid' and v_purchase.status <> 'paid')
    or (p_status = 'refunded' and v_purchase.status = 'paid') then
    if v_purchase.product_snapshot = '{}'::jsonb then
      if p_provider like 'paypal:%' then
        raise exception 'live purchase order snapshot is missing';
      end if;
      raise exception 'purchase order snapshot is missing; manual reconciliation required';
    end if;
    if coalesce(v_purchase.product_snapshot->>'sku', '') <> coalesce(v_purchase.sku, '') then
      raise exception 'purchase order snapshot SKU mismatch';
    end if;
    if not (
      v_purchase.product_snapshot ? 'product_type'
      and v_purchase.product_snapshot ? 'credit_quantity'
      and v_purchase.product_snapshot ? 'interval_days'
      and v_purchase.product_snapshot ? 'pass_type'
      and v_purchase.product_snapshot ? 'price'
      and v_purchase.product_snapshot ? 'currency'
    ) or jsonb_typeof(v_purchase.product_snapshot->'product_type') = 'null'
      or jsonb_typeof(v_purchase.product_snapshot->'credit_quantity') = 'null'
      or jsonb_typeof(v_purchase.product_snapshot->'price') = 'null'
      or jsonb_typeof(v_purchase.product_snapshot->'currency') = 'null' then
      raise exception 'purchase order snapshot is incomplete';
    end if;
    v_product_type := v_purchase.product_snapshot->>'product_type';
    v_credit_quantity := (v_purchase.product_snapshot->>'credit_quantity')::integer;
    v_interval_days := case
      when jsonb_typeof(v_purchase.product_snapshot->'interval_days') = 'null' then null
      else (v_purchase.product_snapshot->>'interval_days')::integer
    end;
    v_pass_type := case
      when jsonb_typeof(v_purchase.product_snapshot->'pass_type') = 'null' then null
      else v_purchase.product_snapshot->>'pass_type'
    end;
    if (v_purchase.product_snapshot->>'price')::numeric is distinct from v_purchase.amount
      or coalesce(v_purchase.product_snapshot->>'currency', '') <> v_purchase.currency then
      raise exception 'purchase amount does not match its order snapshot';
    end if;
    if v_product_type not in ('credits', 'entitlement') or v_credit_quantity < 0
      or (v_interval_days is not null and v_interval_days < 1) then
      raise exception 'purchase order snapshot contains invalid product terms';
    end if;
  end if;

  if p_status = 'paid' then
    if v_purchase.status <> 'paid' then
      if v_product_type = 'credits' then
        if v_credit_quantity > 0 then
          perform public.apply_credit_entry(
            v_purchase.user_id, v_credit_quantity, 'purchase', 'purchase', v_purchase.id::text,
            'purchase_paid:' || v_purchase.id::text
          );
        end if;
      elsif v_product_type = 'entitlement' then
        -- Repurchase extends an active fixed-term pass instead of shortening it.
        select * into v_existing_entitlement from public.entitlements
        where user_id = v_purchase.user_id
          and product_pass_type = coalesce(v_pass_type, v_purchase.sku)
          and status = 'active'
          and (ends_at is null or ends_at > now())
        order by ends_at desc nulls last limit 1 for update;
        v_start := case
          when found and v_existing_entitlement.ends_at is not null and v_existing_entitlement.ends_at > now()
            then v_existing_entitlement.ends_at
          else now()
        end;
        v_end := case
          when v_interval_days is not null then v_start + (v_interval_days * interval '1 day')
          else null
        end;
        insert into public.entitlements (
          user_id, product_pass_type, starts_at, ends_at, status, purchase_id
        ) values (
          v_purchase.user_id, coalesce(v_pass_type, v_purchase.sku), v_start, v_end, 'active', v_purchase.id
        );
        if v_interval_days is not null then
          insert into public.subscriptions (
            user_id, purchase_id, provider, provider_subscription_id, pass_type, status,
            current_period_start, current_period_end, cancel_at_period_end
          ) values (
            v_purchase.user_id, v_purchase.id, p_provider, 'purchase:' || v_purchase.id::text,
            coalesce(v_pass_type, v_purchase.sku), 'active', v_start, v_end, false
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
      if v_product_type = 'credits' then
        if v_credit_quantity > 0 then
          perform public.apply_credit_entry(
            v_purchase.user_id, -v_credit_quantity, 'refund', 'purchase', v_purchase.id::text,
            'purchase_refunded:' || v_purchase.id::text
          );
        end if;
      elsif v_product_type = 'entitlement' then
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
    if v_purchase.status <> 'paid' then
      update public.purchases set status = p_status, updated_at = now() where id = p_purchase_id;
    end if;
  end if;
  return p_purchase_id;
end;
$$;

revoke all on function public.fulfill_purchase_verified(uuid, text, text, text, text, text, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.fulfill_purchase_verified(uuid, text, text, text, text, text, jsonb, jsonb) to service_role;

-- Pending checkout cancellation never grants or reverses credits. It is separate
-- from provider fulfillment so a browser-initiated cancel cannot forge a payment.
create or replace function public.cancel_pending_purchase(
  p_purchase_id uuid,
  p_user_id uuid,
  p_provider text,
  p_provider_event_id text,
  p_payload jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_purchase public.purchases%rowtype;
  v_event public.payment_events%rowtype;
begin
  select * into v_purchase from public.purchases where id = p_purchase_id for update;
  if not found or v_purchase.user_id is distinct from p_user_id then
    raise exception 'purchase not found';
  end if;
  if v_purchase.provider is distinct from p_provider then
    raise exception 'purchase provider mismatch';
  end if;
  if v_purchase.status = 'cancelled' then return p_purchase_id; end if;
  if v_purchase.status <> 'pending' then
    raise exception 'only pending purchases can be cancelled';
  end if;
  select * into v_event from public.payment_events
  where provider = p_provider and provider_event_id = p_provider_event_id;
  if found then
    if v_event.purchase_id is distinct from p_purchase_id then
      raise exception 'provider event ID belongs to another record';
    end if;
    return p_purchase_id;
  end if;
  insert into public.payment_events (
    provider, provider_event_id, event_type, purchase_id, payload,
    verification_status, verification_provider, verified_at
  ) values (
    p_provider, p_provider_event_id, 'purchase.cancelled', p_purchase_id, coalesce(p_payload, '{}'::jsonb),
    'local', 'user_cancel', now()
  );
  update public.purchases set status = 'cancelled', updated_at = now() where id = p_purchase_id;
  return p_purchase_id;
end;
$$;

revoke all on function public.cancel_pending_purchase(uuid, uuid, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.cancel_pending_purchase(uuid, uuid, text, text, jsonb) to service_role;

-- Atomic download reservation. The browser sends only a tool name and an
-- idempotency key; it never sends a balance, credit delta, or document content.
create or replace function public.reserve_download(
  p_user_id uuid,
  p_tool text,
  p_spec_slug text default null,
  p_idempotency_key text default null,
  p_credit_cost integer default 1
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_download public.downloads%rowtype;
  v_entitlement public.entitlements%rowtype;
  v_download_id uuid;
  v_credit_entry_id uuid;
  v_balance integer;
  v_authorization text;
begin
  if p_tool not in ('passport-full', 'pdf-ocr-docx', 'pdf-word-pro') then
    raise exception 'unsupported download tool';
  end if;
  if p_credit_cost is distinct from 1 then
    raise exception 'download credit cost is fixed by the server';
  end if;
  if p_tool = 'passport-full' then
    if p_spec_slug is null or not exists (
      select 1 from public.photo_specs
      where slug = p_spec_slug and verification_status = 'verified' and launch_enabled
    ) then
      raise exception 'passport download requires a verified launch-enabled specification';
    end if;
  elsif p_spec_slug is not null then
    raise exception 'photo specification is only valid for passport downloads';
  end if;
  if p_idempotency_key is null or length(p_idempotency_key) < 8 or length(p_idempotency_key) > 200 then
    raise exception 'a valid idempotency key is required';
  end if;
  -- A download has no purchase row to lock, so serialize its idempotency key
  -- explicitly before the existence check and reservation insert.
  perform pg_advisory_xact_lock(hashtext('applykit:download'), hashtext(p_idempotency_key));
  if p_credit_cost < 1 or p_credit_cost > 100 then
    raise exception 'invalid credit cost';
  end if;

  select * into v_download from public.downloads where idempotency_key = p_idempotency_key;
  if found then
    if v_download.user_id is distinct from p_user_id then
      raise exception 'download idempotency key belongs to another user';
    end if;
    if v_download.tool is distinct from p_tool or v_download.spec_slug is distinct from p_spec_slug then
      raise exception 'download idempotency key belongs to a different tool or specification';
    end if;
    select current_balance into v_balance from public.credit_balances where user_id = p_user_id;
    return jsonb_build_object(
      'downloadId', v_download.id, 'status', v_download.status,
      'authorizationType', v_download.authorization_type,
      'balance', coalesce(v_balance, 0), 'entitlementId', null
    );
  end if;

  select * into v_entitlement from public.entitlements
  where user_id = p_user_id and status = 'active'
    and product_pass_type in ('job-search-pass', 'pdf-image-plus', 'seller-pro')
    and (ends_at is null or ends_at > now())
  order by ends_at desc nulls last limit 1 for update;

  v_download_id := gen_random_uuid();
  v_authorization := case when v_entitlement.id is null then 'credit' else 'entitlement' end;
  insert into public.downloads (
    id, user_id, spec_slug, tool, preview_or_full, status, authorization_type, idempotency_key
  ) values (
    v_download_id, p_user_id, p_spec_slug, p_tool, 'full', 'reserved', v_authorization, p_idempotency_key
  );

  if v_entitlement.id is null then
    v_balance := public.apply_credit_entry(
      p_user_id, -p_credit_cost, 'download', 'download', v_download_id::text,
      'download_reserved:' || v_download_id::text
    );
    select id into v_credit_entry_id from public.credit_ledger
    where idempotency_key = 'download_reserved:' || v_download_id::text;
    update public.downloads set credit_entry_id = v_credit_entry_id where id = v_download_id;
  else
    select current_balance into v_balance from public.credit_balances where user_id = p_user_id;
  end if;

  return jsonb_build_object(
    'downloadId', v_download_id, 'status', 'reserved', 'authorizationType', v_authorization,
    'balance', coalesce(v_balance, 0), 'entitlementId', v_entitlement.id
  );
end;
$$;

revoke all on function public.reserve_download(uuid, text, text, text, integer) from public, anon, authenticated;
grant execute on function public.reserve_download(uuid, text, text, text, integer) to service_role;

create or replace function public.complete_download(p_download_id uuid, p_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_status text;
begin
  select id, status into v_id, v_status from public.downloads
  where id = p_download_id and user_id = p_user_id for update;
  if not found then return false; end if;
  if v_status = 'consumed' then return true; end if;
  if v_status <> 'reserved' then return false; end if;
  update public.downloads set status = 'consumed', consumed_at = now() where id = v_id;
  return true;
end;
$$;

revoke all on function public.complete_download(uuid, uuid) from public, anon, authenticated;
grant execute on function public.complete_download(uuid, uuid) to service_role;

-- A failed/cancelled browser export can be reversed with an explicit compensating
-- ledger entry. Completed downloads cannot be released after consumption.
create or replace function public.release_download(p_download_id uuid, p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_download public.downloads%rowtype;
  v_entry public.credit_ledger%rowtype;
  v_balance integer;
begin
  select * into v_download from public.downloads where id = p_download_id for update;
  if not found or v_download.user_id is distinct from p_user_id then
    raise exception 'download not found';
  end if;
  if v_download.status = 'consumed' then
    raise exception 'a consumed download cannot be released';
  end if;
  if v_download.status = 'released' then
    select current_balance into v_balance from public.credit_balances where user_id = p_user_id;
    return jsonb_build_object('downloadId', v_download.id, 'status', 'released', 'balance', coalesce(v_balance, 0));
  end if;
  if v_download.status <> 'reserved' then
    raise exception 'download is not reserved';
  end if;

  update public.downloads set status = 'released', released_at = now() where id = p_download_id;
  if v_download.authorization_type = 'credit' then
    if v_download.credit_entry_id is null then raise exception 'download credit entry is missing'; end if;
    select * into v_entry from public.credit_ledger where id = v_download.credit_entry_id;
    if not found or v_entry.delta >= 0 then raise exception 'invalid download credit entry'; end if;
    v_balance := public.apply_credit_entry(
      p_user_id, -v_entry.delta, 'download_release', 'download', v_download.id::text,
      'download_released:' || v_download.id::text
    );
  else
    select current_balance into v_balance from public.credit_balances where user_id = p_user_id;
  end if;
  return jsonb_build_object('downloadId', v_download.id, 'status', 'released', 'balance', coalesce(v_balance, 0));
end;
$$;

revoke all on function public.release_download(uuid, uuid) from public, anon, authenticated;
grant execute on function public.release_download(uuid, uuid) to service_role;

alter table public.downloads enable row level security;
revoke all on table public.downloads from anon, authenticated;
grant select on table public.downloads to authenticated;
grant all on table public.downloads to service_role;
drop policy if exists "downloads_select_own" on public.downloads;
create policy "downloads_select_own" on public.downloads
for select to authenticated using (auth.uid() = user_id or public.is_admin());
