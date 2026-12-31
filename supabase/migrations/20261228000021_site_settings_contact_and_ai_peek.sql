-- Founder-requested site-settings, contact, and AI plagiarism-peek support.
-- Site design settings are owner-editable key/value pairs the layout applies
-- at render time (theme color, font, custom CSS, logo, favicon, promo
-- discount, AI prompt overrides). Contact messages are stored for reliability
-- and emailed best-effort. The free AI plagiarism peek uses the existing
-- preview rate-limit table with an additional unit name.

-- Owner-editable site settings (public read is intentional: theme, logo, and
-- promo values are part of the public page; secrets never live here).
create table if not exists public.site_settings (
  key text primary key,
  value text not null,
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now()
);
alter table public.site_settings enable row level security;
revoke all on table public.site_settings from public, anon, authenticated;
grant select on table public.site_settings to anon, authenticated;
grant all on table public.site_settings to service_role;

create or replace function public.update_site_setting(p_key text, p_value text)
returns text language plpgsql security definer set search_path = public, auth
as $$
begin
  perform public.assert_admin_owner();
  if p_key is null or p_key !~ '^[a-z0-9_]{1,60}$' then raise exception 'invalid setting key'; end if;
  if p_value is null or length(p_value) > 20000 then raise exception 'setting value is too long'; end if;
  insert into public.site_settings (key, value, updated_by)
  values (p_key, p_value, auth.uid())
  on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now();
  return p_key;
end;
$$;
revoke all on function public.update_site_setting(text, text) from public, anon, authenticated;
grant execute on function public.update_site_setting(text, text) to authenticated, service_role;

-- Public site-assets bucket for logo/favicon uploads by the founder.
-- Storage bucket + founder-only write policies, applied only where the
-- Supabase storage schema exists (the PGlite regression harness replays
-- migrations without it). Statements run dynamically inside the guard.
do $$
begin
  if to_regclass('storage.objects') is not null and to_regclass('storage.buckets') is not null then
    execute 'insert into storage.buckets (id, name, public) values (''site-assets'', ''site-assets'', true) on conflict (id) do nothing';
    execute 'drop policy if exists "Founder manages site assets" on storage.objects';
    execute 'create policy "Founder manages site assets" on storage.objects for insert to authenticated with check (bucket_id = ''site-assets'' and (public.is_owner() or public.is_admin()))';
    execute 'drop policy if exists "Founder updates site assets" on storage.objects';
    execute 'create policy "Founder updates site assets" on storage.objects for update to authenticated using (bucket_id = ''site-assets'' and (public.is_owner() or public.is_admin()))';
    execute 'drop policy if exists "Founder deletes site assets" on storage.objects';
    execute 'create policy "Founder deletes site assets" on storage.objects for delete to authenticated using (bucket_id = ''site-assets'' and (public.is_owner() or public.is_admin()))';
  end if;
end $$;

create table if not exists public.contact_messages (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null,
  topic text not null,
  message text not null,
  emailed_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.contact_messages enable row level security;
revoke all on table public.contact_messages from public, anon, authenticated;
grant all on table public.contact_messages to service_role;

-- The free AI plagiarism peek joins the preview rate-limit/budget table.
-- The existing claim_ai_text_preview whitelist is extended in place.
create or replace function public.claim_ai_text_preview(p_user_id uuid, p_unit text, p_estimated_cost_usd numeric)
returns integer language plpgsql security definer set search_path = public, auth
as $$
declare
  v_count integer;
  v_spent numeric;
  v_budget numeric;
begin
  if p_user_id is null or not exists (
    select 1 from auth.users where id = p_user_id and email_confirmed_at is not null
  ) then raise exception 'confirmed user required'; end if;
  if p_unit not in ('paraphraser', 'seller-keyword-ai', 'listing-improver', 'review-insights-ai', 'plagiarism-peek') then
    raise exception 'unknown preview unit';
  end if;
  if p_estimated_cost_usd is null or p_estimated_cost_usd < 0 then raise exception 'invalid preview cost'; end if;
  perform pg_advisory_xact_lock(hashtext('applykit:ai-text-preview'), hashtext(p_user_id::text));
  select count(*) into v_count from public.ai_text_previews
  where user_id = p_user_id and created_at >= now() - interval '1 hour';
  if v_count >= 5 then raise exception 'AI preview rate limit reached'; end if;
  select coalesce(monthly_budget_usd, 0) into v_budget from public.ai_budget_settings where id = true for update;
  select coalesce(sum(estimated_cost_usd), 0) into v_spent
  from public.provider_unit_usage where status in ('reserved', 'completed', 'review')
    and created_at >= date_trunc('month', now());
  select v_spent + coalesce((select sum(estimated_cost_usd) from public.translate_block_jobs
    where status in ('reserved', 'completed') and created_at >= date_trunc('month', now())), 0)
  into v_spent;
  select v_spent + coalesce((select sum(estimated_cost_usd) from public.ai_text_previews
    where created_at >= date_trunc('month', now())), 0) into v_spent;
  if v_spent + p_estimated_cost_usd > v_budget then raise exception 'monthly AI budget reached'; end if;
  insert into public.ai_text_previews (user_id, unit, estimated_cost_usd)
  values (p_user_id, p_unit, p_estimated_cost_usd);
  return 5 - v_count - 1;
end;
$$;
revoke all on function public.claim_ai_text_preview(uuid, text, numeric) from public, anon, authenticated;
grant execute on function public.claim_ai_text_preview(uuid, text, numeric) to service_role;

-- Promotional discount (founder-set percentage, 0-50): checkout amounts are
-- computed from the approved catalog price with the discount applied, so the
-- purchase row, PayPal order, and echo verification stay consistent.
-- Discount-aware rewrite of the CURRENT (000006) create_provider_checkout.
-- Everything from 000006 is preserved: advisory idempotency lock, approval
-- gates for the paid catalog, and the immutable product_snapshot (now
-- extended with list_price and discount_percent so fulfillment and receipts
-- can show exactly what was charged). Only the inserted amount changes when
-- a founder-set discount_percent (integer 0-50) is active.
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
  v_discount numeric;
  v_amount numeric;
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

  begin
    v_discount := coalesce((select nullif(value, '')::numeric from public.site_settings where key = 'discount_percent'), 0);
  exception when others then
    v_discount := 0;
  end;
  if v_discount is null or v_discount < 0 or v_discount > 50 or v_discount <> floor(v_discount) then
    v_discount := 0;
  end if;
  v_amount := round(v_product.price * (100 - v_discount) / 100, 2);
  if v_amount <= 0 then
    v_amount := v_product.price;
  end if;

  v_snapshot := jsonb_build_object(
    'sku', v_product.sku,
    'name', coalesce(v_product.name, v_product.sku),
    'product_type', v_product.product_type,
    'credit_quantity', v_product.credit_quantity,
    'interval_days', v_product.interval_days,
    'pass_type', v_product.pass_type,
    'price', v_product.price,
    'currency', v_product.currency,
    'list_price', v_product.price,
    'discount_percent', v_discount
  );

  insert into public.purchases (
    id, user_id, sku, amount, currency, status, provider, idempotency_key, product_snapshot
  ) values (
    p_purchase_id, p_user_id, v_product.sku, v_amount, v_product.currency,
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
