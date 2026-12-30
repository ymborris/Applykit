-- ApplyKit-only PayPal sandbox-first catalog and checkout approval rules.
-- Local until separately approved and applied to ApplyKit only. Apply after
-- migrations 000006, 000008, and 000009; never run this against MarketLift.
--
-- The six positive-price rows are one-time catalog terms, not an activation.
-- They remain inactive/draft with no approval identity until the confirmed
-- owner uses /admin after sandbox verification. PDF/Image Plus and Seller Pro
-- remain the only inactive subscription anchors. No row creates a recurring plan.

insert into public.credit_products (
  sku, credit_quantity, price, currency, active, provider_price_id, is_sandbox,
  product_type, pass_type, interval_days, name, sort_order, catalog_status,
  approved_at, approved_by
) values
  ('credits_single', 1, 2.99, 'USD', false, null, false, 'credits', null, null,
   'Single credit', 10, 'draft', null, null),
  ('credits_starter', 5, 4.99, 'USD', false, null, false, 'credits', null, null,
   'Starter credit pack', 20, 'draft', null, null),
  ('credits_creator', 20, 14.99, 'USD', false, null, false, 'credits', null, null,
   'Creator credit pack', 30, 'draft', null, null),
  ('job_search_pass_30d', 0, 7.99, 'USD', false, null, false, 'entitlement',
   'job-search-pass', 30, 'Job Search Pass — 30 days', 40, 'draft', null, null),
  ('student_pass_90d', 0, 14.99, 'USD', false, null, false, 'entitlement',
   'student-pass', 90, 'Student Pass — 90 days', 94, 'draft', null, null),
  ('all_access_pass_90d', 0, 24.99, 'USD', false, null, false, 'entitlement',
   'general-pass', 90, 'General / All Access — 90 days', 95, 'draft', null, null),
  ('pdf_image_plus_monthly', 0, 4.99, 'USD', false, null, false, 'entitlement',
   'pdf-image-plus', 30, 'PDF/Image Plus — monthly anchor', 90, 'price_anchor', null, null),
  ('pdf_image_plus_yearly', 0, 39.00, 'USD', false, null, false, 'entitlement',
   'pdf-image-plus', 365, 'PDF/Image Plus — yearly anchor', 91, 'price_anchor', null, null),
  ('seller_pro_monthly', 0, 12.99, 'USD', false, null, false, 'entitlement',
   'seller-pro', 30, 'Seller Pro — monthly anchor', 92, 'price_anchor', null, null),
  ('seller_pro_yearly', 0, 99.00, 'USD', false, null, false, 'entitlement',
   'seller-pro', 365, 'Seller Pro — yearly anchor', 93, 'price_anchor', null, null)
on conflict (sku) do update set
  credit_quantity = excluded.credit_quantity,
  price = excluded.price,
  currency = excluded.currency,
  provider_price_id = null,
  is_sandbox = false,
  product_type = excluded.product_type,
  pass_type = excluded.pass_type,
  interval_days = excluded.interval_days,
  name = excluded.name,
  sort_order = excluded.sort_order,
  updated_at = now();

-- Only the six requested non-sandbox SKUs may be checkout-enabled after owner
-- approval. Preserve an already approved row; otherwise keep it draft and
-- inactive. Existing purchase snapshots and ledger rows are never rewritten.
update public.credit_products
set active = false,
    catalog_status = 'draft',
    approved_at = null,
    approved_by = null,
    provider_price_id = null,
    updated_at = now()
where not is_sandbox
  and sku in (
    'credits_single', 'credits_starter', 'credits_creator', 'job_search_pass_30d',
    'student_pass_90d', 'all_access_pass_90d'
  )
  and catalog_status <> 'approved';

-- Every other real row is an inactive anchor and cannot be checked out.
update public.credit_products
set active = false,
    catalog_status = 'price_anchor',
    approved_at = null,
    approved_by = null,
    provider_price_id = null,
    updated_at = now()
where not is_sandbox
  and sku not in (
    'credits_single', 'credits_starter', 'credits_creator', 'job_search_pass_30d',
    'student_pass_90d', 'all_access_pass_90d'
  );

-- Keep the pass scope explicit: individual AI background, passport, OCR DOCX,
-- and advanced CV/cover/bundle only. Batch AI removal is not included. Credits
-- remain the universal fallback through reserve_download_v2.
update public.download_tool_scopes
set allowed_pass_types = array['job-search-pass']
where tool in (
  'passport-full', 'ai-background-full', 'pdf-ocr-docx',
  'cv-export', 'cover-letter-export', 'application-bundle-export'
);
update public.download_tool_scopes
set allowed_pass_types = '{}'::text[]
where tool = 'ai-background-batch';

-- Earlier versions could create an internal subscription row for a fixed-term
-- PayPal order. Preserve that history but explicitly prevent renewal. Real
-- provider subscription IDs are outside this internal `purchase:` convention.
update public.subscriptions
set cancel_at_period_end = true, updated_at = now()
where provider like 'paypal:%'
  and provider_subscription_id like 'purchase:%';

-- Real PayPal catalog rows start draft/inactive. Sandbox REST requires the
-- catalog approval state; live checkout additionally requires a real owner
-- identity. Keep the existing idempotency and snapshot behavior.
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
    if p_sku not in (
      'credits_single', 'credits_starter', 'credits_creator', 'job_search_pass_30d',
      'student_pass_90d', 'all_access_pass_90d'
    ) then
      raise exception 'product is not in the six-product PayPal catalog';
    end if;
    -- Paid catalog rows must never be attached to the mock provider. Otherwise
    -- a mock capture could fulfill a positive-price purchase without a provider
    -- event. PayPal sandbox REST remains a separate, explicit provider mode.
    if p_provider = 'sandbox' then
      raise exception 'paid catalog products require a PayPal provider';
    end if;
    if v_product.is_sandbox or v_product.price <= 0 then
      raise exception 'a positive-price provider product is required';
    end if;
    if v_product.catalog_status <> 'approved' or v_product.approved_at is null then
      raise exception 'paid product catalog approval is required';
    end if;
    -- Live checkout must always have a real approval identity. The migration
    -- leaves all six rows pending until the confirmed owner activates them.
    if p_provider = 'paypal:live' and v_product.approved_by is null then
      raise exception 'live product catalog approval requires an approved_by user';
    end if;
  elsif p_provider = 'paypal:live'
    or not v_product.is_sandbox
    or v_product.price <> 0
    or p_sku not in (
      'sandbox_photo_credit', 'sandbox_credits_starter', 'sandbox_credits_creator',
      'sandbox_job_search_pass', 'sandbox_student_pass_90d', 'sandbox_all_access_pass_90d'
    ) then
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

-- PayPal Orders API purchases are one-time orders. The fixed-term entitlement
-- is sufficient for Job Search Pass; do not create an auto-renewing subscription
-- record for a PayPal provider. Mock sandbox subscription behavior is unchanged.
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
  -- Serialize same-pass repurchases before selecting the current expiry. The
  -- purchase row lock alone does not protect two different pending purchases.
  perform pg_advisory_xact_lock(
    hashtext('applykit:purchase-fulfillment'),
    hashtext(v_purchase.user_id::text || ':' || coalesce(v_purchase.product_snapshot->>'pass_type', v_purchase.sku))
  );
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
    -- PDF/Image Plus and Seller Pro are display anchors only. A verified event
    -- can reconcile an old refund, but can never create a new anchor grant.
    if p_status = 'paid' and v_purchase.status <> 'paid'
      and v_purchase.sku in (
        'pdf_image_plus_monthly', 'pdf_image_plus_yearly',
        'seller_pro_monthly', 'seller_pro_yearly'
      ) then
      raise exception 'inactive anchor products cannot be fulfilled';
    end if;
    if p_provider like 'paypal:%' and p_status = 'paid' and v_purchase.status <> 'paid'
      and v_purchase.sku not in (
        'credits_single', 'credits_starter', 'credits_creator', 'job_search_pass_30d',
        'student_pass_90d', 'all_access_pass_90d'
      ) then
      raise exception 'product is not in the six-product PayPal catalog';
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
        -- PayPal Orders API orders are one-time purchases, not recurring
        -- subscriptions. Keep the fixed-term entitlement but skip this row for
        -- PayPal providers; mock sandbox subscriptions remain supported.
        if v_interval_days is not null and p_provider not like 'paypal:%' then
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
