-- Additive provider-checkout support for ApplyKit.
-- No paid products are seeded here: catalog prices remain founder-approved data.
-- All functions that create or change payment state are service-role only.

alter table public.purchases add column if not exists checkout_url text;
alter table public.purchases add column if not exists provider_capture_id text;
alter table public.purchases add column if not exists receipt_email_sent_at timestamptz;

create unique index if not exists purchases_provider_capture_idx
  on public.purchases(provider, provider_capture_id) where provider_capture_id is not null;

-- Create or resolve a pending purchase without trusting browser-supplied amounts.
-- p_paid_catalog selects the positive-price provider catalog; the mock catalog is
-- the existing zero-price sandbox catalog.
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
begin
  if p_provider not in ('sandbox', 'paypal:sandbox', 'paypal:live') then
    raise exception 'unsupported provider';
  end if;
  if p_idempotency_key is null or btrim(p_idempotency_key) = '' then
    raise exception 'idempotency key is required';
  end if;

  select * into v_product from public.credit_products
  where sku = p_sku and active;
  if not found then
    raise exception 'product not found';
  end if;
  if p_paid_catalog then
    if v_product.is_sandbox or v_product.price <= 0 then
      raise exception 'a positive-price provider product is required';
    end if;
  elsif not v_product.is_sandbox then
    raise exception 'sandbox product not found';
  end if;

  insert into public.purchases (
    id, user_id, sku, amount, currency, status, provider, idempotency_key
  ) values (
    p_purchase_id, p_user_id, v_product.sku, v_product.price, v_product.currency,
    'pending', p_provider, p_idempotency_key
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

-- Attach the provider order only to the authenticated owner's pending purchase.
create or replace function public.attach_provider_checkout(
  p_purchase_id uuid,
  p_user_id uuid,
  p_checkout_reference text,
  p_checkout_url text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_purchase public.purchases%rowtype;
begin
  if p_checkout_reference is null or btrim(p_checkout_reference) = '' then
    raise exception 'provider checkout reference is required';
  end if;
  select * into v_purchase from public.purchases where id = p_purchase_id for update;
  if not found or v_purchase.user_id is distinct from p_user_id then
    raise exception 'purchase not found';
  end if;
  if v_purchase.status <> 'pending' then
    raise exception 'only pending purchases can be attached to a provider checkout';
  end if;
  if v_purchase.checkout_session_id is not null
    and v_purchase.checkout_session_id <> p_checkout_reference then
    raise exception 'provider checkout reference mismatch';
  end if;

  update public.purchases
  set checkout_session_id = p_checkout_reference,
      provider_reference_id = p_checkout_reference,
      checkout_url = p_checkout_url,
      updated_at = now()
  where id = p_purchase_id;
  return p_purchase_id;
end;
$$;

revoke all on function public.attach_provider_checkout(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.attach_provider_checkout(uuid, uuid, text, text) to service_role;

-- Record provider identifiers independently of fulfillment so a repeated capture
-- or webhook can be reconciled without granting credits twice.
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

-- Receipts are sent by an authenticated route after the user requests one. The
-- marker prevents routine repeated requests from sending duplicate receipts.
create or replace function public.mark_purchase_receipt_sent(
  p_purchase_id uuid,
  p_user_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_purchase_id uuid;
begin
  update public.purchases
  set receipt_email_sent_at = now(), updated_at = now()
  where id = p_purchase_id and user_id = p_user_id
    and status = 'paid' and receipt_email_sent_at is null
  returning id into v_purchase_id;
  return v_purchase_id is not null;
end;
$$;

revoke all on function public.mark_purchase_receipt_sent(uuid, uuid) from public, anon, authenticated;
grant execute on function public.mark_purchase_receipt_sent(uuid, uuid) to service_role;
