-- Founder-requested update: promotions management (discount codes + banners
-- with a finite day window or infinite) and the two-tier AI system.
--
-- Two-tier AI (visitors never see any of this):
--   Tier 1 "free": the founder's own free-tier provider keys. Runs WITHOUT
--     budget accounting. Controlled by the site_settings key ai_free_enabled
--     plus a per-unit free_status on provider_unit_controls. No spike is
--     required for the free tier: the founder's own keys carry the cost.
--   Tier 2 "reserve": the existing measured-cost/budget system. Used
--     automatically when the free tier is disabled for a unit or the provider
--     call fails there (quota exhaustion). Master switch: site_settings key
--     ai_reserve_enabled. Everything fail-closed as before.

-- Promotions: discount codes and banners. days NULL = infinite; otherwise the
-- window is set at creation (and reset on edit) as now() + days.
create table if not exists public.promotions (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('discount', 'banner')),
  label text not null check (length(label) between 1 and 300),
  percent integer not null default 0 check (percent between 0 and 50),
  days integer check (days is null or (days > 0 and days <= 3650)),
  ends_at timestamptz,
  active boolean not null default true,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
alter table public.promotions enable row level security;
revoke all on table public.promotions from public, anon, authenticated;
grant select on table public.promotions to authenticated;
grant all on table public.promotions to service_role;

create or replace function public.create_promotion(
  p_kind text, p_label text, p_percent integer, p_days integer
) returns uuid language plpgsql security definer set search_path = public, auth
as $$
declare
  v_id uuid;
  v_days integer;
begin
  perform public.assert_admin_owner();
  if p_kind not in ('discount', 'banner') then raise exception 'promotion kind must be discount or banner'; end if;
  if p_label is null or btrim(p_label) = '' or length(btrim(p_label)) > 300 then raise exception 'promotion label is required (1-300 characters)'; end if;
  if p_percent is null or p_percent < 0 or p_percent > 50 or p_percent <> floor(p_percent) then raise exception 'percent must be a whole number between 0 and 50'; end if;
  if p_kind = 'banner' then
    v_days := p_days;
  elsif p_days is null or (p_days > 0 and p_days <= 3650 and p_days = floor(p_days)) then
    v_days := p_days;
  else
    raise exception 'days must be a positive whole number or empty for infinite';
  end if;
  insert into public.promotions (kind, label, percent, days, ends_at, created_by)
  values (p_kind, btrim(p_label), p_percent, v_days,
    case when v_days is null then null else now() + make_interval(days => v_days::int) end, auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.create_promotion(text, text, integer, integer) from public, anon, authenticated;
grant execute on function public.create_promotion(text, text, integer, integer) to authenticated, service_role;

create or replace function public.update_promotion(
  p_id uuid, p_label text, p_percent integer, p_days integer, p_active boolean
) returns boolean language plpgsql security definer set search_path = public, auth
as $$
declare
  v_kind text;
  v_days integer;
begin
  perform public.assert_admin_owner();
  select kind into v_kind from public.promotions where id = p_id;
  if not found then raise exception 'promotion not found'; end if;
  if p_label is null or btrim(p_label) = '' or length(btrim(p_label)) > 300 then raise exception 'promotion label is required (1-300 characters)'; end if;
  if p_percent is null or p_percent < 0 or p_percent > 50 or p_percent <> floor(p_percent) then raise exception 'percent must be a whole number between 0 and 50'; end if;
  if v_kind = 'banner' then
    v_days := p_days;
  elsif p_days is null or (p_days > 0 and p_days <= 3650 and p_days = floor(p_days)) then
    v_days := p_days;
  else
    raise exception 'days must be a positive whole number or empty for infinite';
  end if;
  update public.promotions
  set label = btrim(p_label), percent = p_percent, days = v_days,
    ends_at = case when v_days is null then null else now() + make_interval(days => v_days::int) end,
    active = coalesce(p_active, active), updated_by = null
  where id = p_id;
  return true;
end;
$$;
revoke all on function public.update_promotion(uuid, text, integer, integer, boolean) from public, anon, authenticated;
grant execute on function public.update_promotion(uuid, text, integer, integer, boolean) to authenticated, service_role;

create or replace function public.delete_promotion(p_id uuid)
returns boolean language plpgsql security definer set search_path = public
as $$
begin
  perform public.assert_admin_owner();
  delete from public.promotions where id = p_id;
  return found;
end;
$$;
revoke all on function public.delete_promotion(uuid) from public, anon, authenticated;
grant execute on function public.delete_promotion(uuid) to authenticated, service_role;

-- Free-tier AI controls: per-unit free_status without spike requirements.
alter table public.provider_unit_controls
  add column if not exists free_status text not null default 'locked';
alter table public.provider_unit_controls drop constraint if exists provider_unit_controls_free_status_check;
alter table public.provider_unit_controls
  add constraint provider_unit_controls_free_status_check
  check (free_status in ('locked', 'active', 'inactive'));

create or replace function public.set_ai_free_unit_control(p_unit text, p_status text)
returns jsonb language plpgsql security definer set search_path = public, auth
as $$
begin
  perform public.assert_admin_owner();
  if p_unit not in ('plagiarism-report', 'ai-essay', 'advanced-grammar', 'ai-summary',
    'ai-flashcards', 'ai-practice-test', 'paraphraser', 'seller-keyword-ai',
    'listing-improver', 'review-insights-ai', 'translate_block') then
    raise exception 'unknown AI provider unit';
  end if;
  if p_status not in ('locked', 'active', 'inactive') then
    raise exception 'invalid free-tier control state';
  end if;
  -- No spike or budget requirements here: the free tier runs on the founder's
  -- own free-tier provider keys and records no budget spend.
  update public.provider_unit_controls
  set free_status = p_status, updated_by = auth.uid(), updated_at = now()
  where unit = p_unit;
  return jsonb_build_object('unit', p_unit, 'freeStatus', p_status);
end;
$$;
revoke all on function public.set_ai_free_unit_control(text, text) from public, anon, authenticated;
grant execute on function public.set_ai_free_unit_control(text, text) to authenticated, service_role;

-- Global tier switches. Both default ON so the current behaviour (budget-
-- counted reserve path) is preserved until the founder changes a toggle.
insert into public.site_settings (key, value) values
  ('ai_free_enabled', 'true'),
  ('ai_reserve_enabled', 'true')
on conflict (key) do nothing;

-- Discount-aware rewrite of the current create_provider_checkout. Everything
-- from the previous version is preserved (advisory idempotency lock, paid
-- catalog approval gates, immutable product_snapshot with list_price and
-- discount_percent). The applied percentage is the GREATEST of the best active
-- promotion (kind='discount', active, inside its window or infinite) and the
-- legacy site_settings discount_percent fallback.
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

  v_discount := 0;
  begin
    select coalesce(max(percent), 0) into v_discount
    from public.promotions
    where kind = 'discount' and active and (ends_at is null or ends_at > now());
  exception when others then
    v_discount := 0;
  end;
  begin
    v_discount := greatest(v_discount,
      coalesce((select nullif(value, '')::numeric from public.site_settings where key = 'discount_percent'), 0));
  exception when others then
    null;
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
