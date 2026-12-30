-- ApplyKit live PayPal approval and separate CV/cover-letter download charges.
-- Apply after 000008 and 000010. This file is local until separately approved
-- and applied to ApplyKit only; it never changes MarketLift or Netlify secrets.

-- CV and cover-letter previews remain free, but every full document download is
-- a separate one-credit operation. A combined ZIP contains those same two
-- documents: it costs 2 credits without a Pass and 0 extra with an active
-- Job-Search Pass. There is no first-export or bundle discount.
update public.download_tool_scopes
set label = 'CV download', pricing_mode = 'per_pack', credit_cost = 1,
    allowed_pass_types = array['job-search-pass'], available = true
where tool = 'cv-export';
update public.download_tool_scopes
set label = 'Cover letter download', pricing_mode = 'per_pack', credit_cost = 1,
    allowed_pass_types = array['job-search-pass'], available = true
where tool = 'cover-letter-export';
update public.download_tool_scopes
set label = 'CV + cover-letter ZIP', pricing_mode = 'per_pack', credit_cost = 2,
    allowed_pass_types = array['job-search-pass'], available = true
where tool = 'application-bundle-export';

-- The internal v3 function shares one implementation between a read-only quote
-- and an atomic reservation. The public v2 signature remains unchanged for
-- existing OCR, Niche, Seller, and legacy callers.
create or replace function public.reserve_download_v3(
  p_user_id uuid,
  p_tool text,
  p_spec_slug text default null,
  p_idempotency_key text default null,
  p_unit_count integer default 1,
  p_page_count integer default null,
  p_quote boolean default false
)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  v_scope public.download_tool_scopes%rowtype;
  v_download public.downloads%rowtype;
  v_entitlement public.entitlements%rowtype;
  v_download_id uuid;
  v_credit_entry_id uuid;
  v_balance integer;
  v_balance_after integer;
  v_credit_cost integer;
  v_credit_cost_numeric numeric;
  v_authorization text;
  v_pass_type text;
  v_sufficient boolean;
begin
  if p_user_id is null then raise exception 'user is required'; end if;
  select * into v_scope from public.download_tool_scopes where tool = p_tool;
  if not found then raise exception 'unsupported download tool'; end if;
  if not v_scope.available then raise exception 'this paid output is not available yet'; end if;
  -- A bundle is two document reservations, never a single discounted charge.
  -- The public route uses the dedicated atomic bundle functions below.
  if p_tool = 'application-bundle-export' then
    raise exception 'application bundle downloads require reserve_application_bundle_v2';
  end if;
  if p_unit_count is null or p_unit_count < 1 or p_unit_count > v_scope.max_unit_count then
    raise exception 'invalid unit count for this download tool';
  end if;
  if v_scope.pricing_mode = 'per_page_block' then
    if p_unit_count <> 1 or p_page_count is null or p_page_count < 1
      or p_page_count > coalesce(v_scope.max_page_count, 2147483647)
      or v_scope.page_block_size is null or v_scope.page_block_size < 1 then
      raise exception 'invalid OCR page count';
    end if;
  elsif p_page_count is not null then
    raise exception 'page count is only valid for OCR exports';
  end if;

  -- Compliance is checked before either a quote or a reservation can succeed.
  if v_scope.requires_spec then
    if p_spec_slug is null or not exists (
      select 1 from public.photo_specs
      where slug = p_spec_slug
        and verification_status = 'verified'
        and launch_enabled
        and coalesce(conflicts, '[]'::jsonb) = '[]'::jsonb
        and coalesce(requirements->>'referenceOnly', 'false') = 'false'
        and official_source_url like 'https://%'
        and coalesce(requirements->'allowedOperations', '[]'::jsonb) ? 'crop'
        and coalesce(requirements->'allowedOperations', '[]'::jsonb) ? 'resize'
    ) then
      raise exception 'passport download requires a verified editable launch-enabled specification; reference-only records cannot be downloaded';
    end if;
  elsif p_spec_slug is not null then
    raise exception 'photo specification is only valid for passport downloads';
  end if;

  if v_scope.pricing_mode = 'per_unit' then
    v_credit_cost_numeric := v_scope.credit_cost::numeric * p_unit_count;
  elsif v_scope.pricing_mode = 'per_page_block' then
    v_credit_cost_numeric := v_scope.credit_cost::numeric
      * ceil(p_page_count::numeric / v_scope.page_block_size);
  else
    v_credit_cost_numeric := v_scope.credit_cost::numeric;
  end if;
  if v_credit_cost_numeric < 1 or v_credit_cost_numeric > 2147483647 then
    raise exception 'invalid download credit cost';
  end if;
  v_credit_cost := v_credit_cost_numeric::integer;

  if coalesce(p_quote, false) then
    -- A quote is deliberately read-only. It never requires an idempotency key,
    -- inserts a download, or calls apply_credit_entry.
    select * into v_entitlement from public.entitlements
    where user_id = p_user_id and status = 'active'
      and product_pass_type = any(coalesce(v_scope.allowed_pass_types, '{}'::text[]))
      and (ends_at is null or ends_at > now())
    order by ends_at desc nulls last limit 1;
    select coalesce((select current_balance from public.credit_balances where user_id = p_user_id), 0)
    into v_balance;
    v_pass_type := null;
    if v_entitlement.id is not null then
      v_authorization := 'entitlement';
      v_pass_type := v_entitlement.product_pass_type;
      v_balance_after := v_balance;
      v_sufficient := true;
    else
      v_authorization := 'credit';
      v_sufficient := v_balance >= v_credit_cost;
      v_balance_after := case when v_sufficient then v_balance - v_credit_cost else null end;
    end if;
    return jsonb_build_object(
      'quote', true, 'tool', p_tool, 'label', v_scope.label,
      'authorizationType', v_authorization, 'creditCost', v_credit_cost,
      'balance', coalesce(v_balance, 0), 'balanceAfter', v_balance_after,
      'sufficient', v_sufficient, 'entitlementId', v_entitlement.id,
      'passType', v_pass_type, 'unitCount', p_unit_count, 'pageCount', p_page_count
    );
  end if;

  if p_idempotency_key is null or p_idempotency_key !~ '^[A-Za-z0-9:_-]{8,200}$' then
    raise exception 'a valid idempotency key is required';
  end if;
  -- Serialize retries of the same attempt before checking for an existing row.
  perform pg_advisory_xact_lock(hashtext('applykit:download-v2'), hashtext(p_idempotency_key));
  select * into v_download from public.downloads where idempotency_key = p_idempotency_key;
  if found then
    if v_download.user_id is distinct from p_user_id then
      raise exception 'download idempotency key belongs to another user';
    end if;
    if v_download.tool is distinct from p_tool
      or v_download.spec_slug is distinct from p_spec_slug
      or v_download.unit_count is distinct from p_unit_count
      or v_download.page_count is distinct from p_page_count then
      raise exception 'download idempotency key belongs to a different tool, specification, or unit count';
    end if;
    select coalesce((select current_balance from public.credit_balances where user_id = p_user_id), 0)
    into v_balance;
    return jsonb_build_object(
      'downloadId', v_download.id, 'status', v_download.status,
      'authorizationType', v_download.authorization_type,
      'balance', coalesce(v_balance, 0), 'balanceAfter', coalesce(v_balance, 0),
      'sufficient', true, 'entitlementId', null,
      'creditCost', v_download.credit_cost, 'unitCount', v_download.unit_count,
      'pageCount', v_download.page_count, 'passType', v_download.pass_type
    );
  end if;

  -- An active in-scope pass always takes priority over ordinary credits. There
  -- is no first-free branch: CV and cover letter each need their own reservation.
  select * into v_entitlement from public.entitlements
  where user_id = p_user_id and status = 'active'
    and product_pass_type = any(coalesce(v_scope.allowed_pass_types, '{}'::text[]))
    and (ends_at is null or ends_at > now())
  order by ends_at desc nulls last limit 1 for update;

  v_pass_type := null;
  if v_entitlement.id is not null then
    v_authorization := 'entitlement';
    v_pass_type := v_entitlement.product_pass_type;
  else
    v_authorization := 'credit';
  end if;

  v_download_id := gen_random_uuid();
  insert into public.downloads (
    id, user_id, spec_slug, tool, preview_or_full, status, authorization_type,
    idempotency_key, unit_count, page_count, credit_cost, pass_type
  ) values (
    v_download_id, p_user_id, p_spec_slug, p_tool, 'full', 'reserved', v_authorization,
    p_idempotency_key, p_unit_count, p_page_count, v_credit_cost, v_pass_type
  );

  if v_authorization = 'credit' then
    v_balance := public.apply_credit_entry(
      p_user_id, -v_credit_cost, 'download', 'download', v_download_id::text,
      'download_reserved:' || v_download_id::text
    );
    select id into v_credit_entry_id from public.credit_ledger
    where idempotency_key = 'download_reserved:' || v_download_id::text;
    update public.downloads set credit_entry_id = v_credit_entry_id where id = v_download_id;
    v_balance_after := v_balance;
  else
    select coalesce((select current_balance from public.credit_balances where user_id = p_user_id), 0)
    into v_balance;
    v_balance_after := v_balance;
  end if;
  v_sufficient := true;

  return jsonb_build_object(
    'downloadId', v_download_id, 'status', 'reserved', 'authorizationType', v_authorization,
    'balance', coalesce(v_balance, 0), 'balanceAfter', v_balance_after,
    'sufficient', v_sufficient, 'entitlementId', v_entitlement.id,
    'creditCost', v_credit_cost, 'unitCount', p_unit_count, 'pageCount', p_page_count,
    'passType', v_pass_type
  );
end;
$$;

revoke all on function public.reserve_download_v3(uuid, text, text, text, integer, integer, boolean) from public, anon, authenticated;
grant execute on function public.reserve_download_v3(uuid, text, text, text, integer, integer, boolean) to service_role;

create or replace function public.reserve_download_v2(
  p_user_id uuid,
  p_tool text,
  p_spec_slug text default null,
  p_idempotency_key text default null,
  p_unit_count integer default 1,
  p_page_count integer default null
)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
begin
  return public.reserve_download_v3(
    p_user_id, p_tool, p_spec_slug, p_idempotency_key, p_unit_count, p_page_count, false
  );
end;
$$;

revoke all on function public.reserve_download_v2(uuid, text, text, text, integer, integer) from public, anon, authenticated;
grant execute on function public.reserve_download_v2(uuid, text, text, text, integer, integer) to service_role;

create or replace function public.quote_download_v2(
  p_user_id uuid,
  p_tool text,
  p_spec_slug text default null,
  p_unit_count integer default 1,
  p_page_count integer default null
)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
begin
  return public.reserve_download_v3(
    p_user_id, p_tool, p_spec_slug, null, p_unit_count, p_page_count, true
  );
end;
$$;

revoke all on function public.quote_download_v2(uuid, text, text, integer, integer) from public, anon, authenticated;
grant execute on function public.quote_download_v2(uuid, text, text, integer, integer) to service_role;

-- A combined application ZIP is packaging, not a third document. The parent row
-- groups exactly two child download reservations so both can be charged,
-- completed, or reversed in one database transaction.
create table if not exists public.application_bundle_reservations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  idempotency_key text not null unique,
  cv_download_id uuid not null references public.downloads(id) on delete cascade,
  cover_download_id uuid not null references public.downloads(id) on delete cascade,
  status text not null default 'reserved' check (status in ('reserved', 'consumed', 'released')),
  created_at timestamptz not null default now(),
  consumed_at timestamptz,
  released_at timestamptz
);
create index if not exists application_bundle_reservations_user_idx
  on public.application_bundle_reservations(user_id, status, created_at desc);
alter table public.application_bundle_reservations enable row level security;
revoke all on table public.application_bundle_reservations from public, anon, authenticated;
grant all on table public.application_bundle_reservations to service_role;

create or replace function public.reserve_application_bundle_v2(
  p_user_id uuid,
  p_idempotency_key text default null,
  p_quote boolean default false
)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  v_existing public.application_bundle_reservations%rowtype;
  v_cv_quote jsonb;
  v_cover_quote jsonb;
  v_cv_row public.downloads%rowtype;
  v_cover_row public.downloads%rowtype;
  v_cv_download uuid;
  v_cover_download uuid;
  v_bundle_id uuid;
  v_balance integer;
  v_nominal integer;
  v_due integer;
  v_sufficient boolean;
begin
  if p_user_id is null then raise exception 'user is required'; end if;

  if coalesce(p_quote, false) then
    -- Read-only quote: call the same scoped policy as the two individual
    -- downloads, but never insert a row or apply a ledger entry.
    v_cv_quote := public.reserve_download_v3(p_user_id, 'cv-export', null, null, 1, null, true);
    v_cover_quote := public.reserve_download_v3(p_user_id, 'cover-letter-export', null, null, 1, null, true);
    v_balance := coalesce((v_cv_quote->>'balance')::integer, 0);
    v_nominal := coalesce((v_cv_quote->>'creditCost')::integer, 0)
      + coalesce((v_cover_quote->>'creditCost')::integer, 0);
    v_due := (case when v_cv_quote->>'authorizationType' = 'entitlement' then 0
      else coalesce((v_cv_quote->>'creditCost')::integer, 0) end)
      + (case when v_cover_quote->>'authorizationType' = 'entitlement' then 0
      else coalesce((v_cover_quote->>'creditCost')::integer, 0) end);
    v_sufficient := v_due = 0 or v_balance >= v_due;
    return jsonb_build_object(
      'quote', true, 'tool', 'application-bundle-export', 'label', 'CV + cover-letter ZIP',
      'authorizationType', case when v_due = 0 then 'entitlement' else 'credit' end,
      'creditCost', v_nominal, 'chargeCreditCost', v_due,
      'balance', v_balance,
      'balanceAfter', case when v_sufficient then v_balance - v_due else null end,
      'sufficient', v_sufficient, 'unitCount', 1, 'documentCount', 2,
      'documents', jsonb_build_array(v_cv_quote, v_cover_quote)
    );
  end if;

  -- Leave room for the two derived child keys within downloads.idempotency_key's
  -- 200-character limit. The browser's UUID keys are much shorter.
  if p_idempotency_key is null or length(p_idempotency_key) > 180
    or p_idempotency_key !~ '^[A-Za-z0-9:_-]{8,200}$' then
    raise exception 'a valid idempotency key is required';
  end if;
  perform pg_advisory_xact_lock(hashtext('applykit:application-bundle'), hashtext(p_idempotency_key));

  select * into v_existing from public.application_bundle_reservations
  where idempotency_key = p_idempotency_key for update;
  if found then
    if v_existing.user_id is distinct from p_user_id then
      raise exception 'bundle idempotency key belongs to another user';
    end if;
    select * into v_cv_row from public.downloads where id = v_existing.cv_download_id;
    select * into v_cover_row from public.downloads where id = v_existing.cover_download_id;
    if not found or v_cv_row.id is null or v_cover_row.id is null then
      raise exception 'bundle document reservation is missing';
    end if;
    v_balance := coalesce((select current_balance from public.credit_balances where user_id = p_user_id), 0);
    v_nominal := v_cv_row.credit_cost + v_cover_row.credit_cost;
    v_due := (case when v_cv_row.authorization_type = 'credit' then v_cv_row.credit_cost else 0 end)
      + (case when v_cover_row.authorization_type = 'credit' then v_cover_row.credit_cost else 0 end);
    return jsonb_build_object(
      'downloadId', v_existing.id, 'bundleId', v_existing.id, 'status', v_existing.status,
      'authorizationType', case when v_due = 0 then 'entitlement' else 'credit' end,
      'balance', v_balance, 'balanceAfter', v_balance, 'sufficient', true,
      'creditCost', v_nominal, 'chargeCreditCost', v_due,
      'unitCount', 1, 'documentCount', 2,
      'downloadIds', jsonb_build_array(v_cv_row.id, v_cover_row.id),
      'passType', case when v_due = 0 then 'job-search-pass' else null end
    );
  end if;

  -- Use the same per-child advisory locks as reserve_download_v3 before the
  -- collision check. This closes the race where an unrelated single-document
  -- reservation could otherwise appear between the check and child insert.
  perform pg_advisory_xact_lock(hashtext('applykit:download-v2'), hashtext(p_idempotency_key || ':cv-export'));
  perform pg_advisory_xact_lock(hashtext('applykit:download-v2'), hashtext(p_idempotency_key || ':cover-letter-export'));

  -- A new parent must never adopt an unrelated single-document reservation
  -- whose key happens to match a derived child key. Existing parent retries
  -- were handled above; any child row here is a conflict and must roll back.
  if exists (
    select 1 from public.downloads
    where idempotency_key in (p_idempotency_key || ':cv-export', p_idempotency_key || ':cover-letter-export')
  ) then
    raise exception 'bundle child idempotency key belongs to a different export';
  end if;

  -- These calls share the outer transaction. If either child is unavailable,
  -- has insufficient credits, or conflicts with another attempt, the exception
  -- rolls back the first child and its ledger entry as well.
  v_cv_quote := public.reserve_download_v3(
    p_user_id, 'cv-export', null, p_idempotency_key || ':cv-export', 1, null, false
  );
  if v_cv_quote->>'status' <> 'reserved' then
    raise exception 'CV document reservation could not be reserved';
  end if;
  v_cover_quote := public.reserve_download_v3(
    p_user_id, 'cover-letter-export', null, p_idempotency_key || ':cover-letter-export', 1, null, false
  );
  if v_cover_quote->>'status' <> 'reserved' then
    raise exception 'cover-letter reservation could not be reserved';
  end if;
  v_cv_download := (v_cv_quote->>'downloadId')::uuid;
  v_cover_download := (v_cover_quote->>'downloadId')::uuid;

  insert into public.application_bundle_reservations (
    user_id, idempotency_key, cv_download_id, cover_download_id
  ) values (p_user_id, p_idempotency_key, v_cv_download, v_cover_download)
  returning id into v_bundle_id;

  v_balance := coalesce((select current_balance from public.credit_balances where user_id = p_user_id), 0);
  v_nominal := coalesce((v_cv_quote->>'creditCost')::integer, 0)
    + coalesce((v_cover_quote->>'creditCost')::integer, 0);
  v_due := (case when v_cv_quote->>'authorizationType' = 'entitlement' then 0
    else coalesce((v_cv_quote->>'creditCost')::integer, 0) end)
    + (case when v_cover_quote->>'authorizationType' = 'entitlement' then 0
    else coalesce((v_cover_quote->>'creditCost')::integer, 0) end);
  return jsonb_build_object(
    'downloadId', v_bundle_id, 'bundleId', v_bundle_id, 'status', 'reserved',
    'authorizationType', case when v_due = 0 then 'entitlement' else 'credit' end,
    'balance', v_balance, 'balanceAfter', v_balance, 'sufficient', true,
    'creditCost', v_nominal, 'chargeCreditCost', v_due,
    'unitCount', 1, 'documentCount', 2,
    'downloadIds', jsonb_build_array(v_cv_download, v_cover_download),
    'documents', jsonb_build_array(v_cv_quote, v_cover_quote),
    'passType', case when v_due = 0 then 'job-search-pass' else null end
  );
end;
$$;

revoke all on function public.reserve_application_bundle_v2(uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.reserve_application_bundle_v2(uuid, text, boolean) to service_role;

create or replace function public.quote_application_bundle_v2(p_user_id uuid)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
begin
  return public.reserve_application_bundle_v2(p_user_id, null, true);
end;
$$;

revoke all on function public.quote_application_bundle_v2(uuid) from public, anon, authenticated;
grant execute on function public.quote_application_bundle_v2(uuid) to service_role;

create or replace function public.complete_application_bundle(p_bundle_id uuid, p_user_id uuid)
returns boolean
language plpgsql
security definer set search_path = public
as $$
declare
  v_bundle public.application_bundle_reservations%rowtype;
  v_cv public.downloads%rowtype;
  v_cover public.downloads%rowtype;
begin
  select * into v_bundle from public.application_bundle_reservations
  where id = p_bundle_id for update;
  if not found or v_bundle.user_id is distinct from p_user_id then return false; end if;
  if v_bundle.status = 'consumed' then return true; end if;
  if v_bundle.status <> 'reserved' then return false; end if;

  select * into v_cv from public.downloads where id = v_bundle.cv_download_id for update;
  select * into v_cover from public.downloads where id = v_bundle.cover_download_id for update;
  if not found or v_cv.id is null or v_cover.id is null then
    raise exception 'bundle document reservation is missing';
  end if;
  if v_cv.status <> 'reserved' or v_cover.status <> 'reserved' then
    raise exception 'bundle documents are not both reserved';
  end if;
  update public.downloads set status = 'consumed', consumed_at = now()
  where id in (v_cv.id, v_cover.id);
  update public.application_bundle_reservations
  set status = 'consumed', consumed_at = now() where id = p_bundle_id;
  return true;
end;
$$;

revoke all on function public.complete_application_bundle(uuid, uuid) from public, anon, authenticated;
grant execute on function public.complete_application_bundle(uuid, uuid) to service_role;

create or replace function public.release_application_bundle(p_bundle_id uuid, p_user_id uuid)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  v_bundle public.application_bundle_reservations%rowtype;
  v_cv public.downloads%rowtype;
  v_cover public.downloads%rowtype;
  v_balance integer;
begin
  select * into v_bundle from public.application_bundle_reservations
  where id = p_bundle_id for update;
  if not found or v_bundle.user_id is distinct from p_user_id then
    raise exception 'bundle reservation not found';
  end if;
  if v_bundle.status = 'released' then
    select coalesce((select current_balance from public.credit_balances where user_id = p_user_id), 0)
    into v_balance;
    return jsonb_build_object(
      'downloadId', v_bundle.id, 'bundleId', v_bundle.id, 'status', 'released',
      'balance', v_balance, 'downloadIds', jsonb_build_array(v_bundle.cv_download_id, v_bundle.cover_download_id)
    );
  end if;
  if v_bundle.status = 'consumed' then raise exception 'a consumed bundle cannot be released'; end if;
  if v_bundle.status <> 'reserved' then raise exception 'bundle is not reserved'; end if;

  select * into v_cv from public.downloads where id = v_bundle.cv_download_id for update;
  select * into v_cover from public.downloads where id = v_bundle.cover_download_id for update;
  if not found or v_cv.id is null or v_cover.id is null then
    raise exception 'bundle document reservation is missing';
  end if;
  if v_cv.status <> 'reserved' or v_cover.status <> 'reserved' then
    raise exception 'bundle documents are not both reserved';
  end if;

  -- If either compensation fails, this whole function rolls back, including the
  -- first child's compensating ledger entry.
  perform public.release_download(v_cv.id, p_user_id);
  perform public.release_download(v_cover.id, p_user_id);
  update public.application_bundle_reservations
  set status = 'released', released_at = now() where id = p_bundle_id;
  select coalesce((select current_balance from public.credit_balances where user_id = p_user_id), 0)
  into v_balance;
  return jsonb_build_object(
    'downloadId', v_bundle.id, 'bundleId', v_bundle.id, 'status', 'released',
    'balance', v_balance, 'downloadIds', jsonb_build_array(v_cv.id, v_cover.id)
  );
end;
$$;

revoke all on function public.release_application_bundle(uuid, uuid) from public, anon, authenticated;
grant execute on function public.release_application_bundle(uuid, uuid) to service_role;

-- Live approval is an explicit owner action, not a fabricated system user. The
-- founder must have a confirmed ApplyKit account and the owner role first.
create or replace function public.approve_live_paypal_catalog()
returns integer
language plpgsql
security definer set search_path = public, auth
as $$
declare
  v_approver uuid := auth.uid();
  v_updated integer;
begin
  if v_approver is null or not public.is_owner()
    or not exists (
      select 1 from auth.users
      where id = v_approver and email_confirmed_at is not null
    ) then
    raise exception 'owner approval required for live PayPal catalog';
  end if;

  -- Approve only the exact six founder-approved one-time products. Do not
  -- approve a row whose price, quantity, currency, or Pass terms were changed.
  if (
    select count(*)
    from (values
      ('credits_single', 1, 2.99::numeric, 'credits', null::text, null::integer),
      ('credits_starter', 5, 4.99::numeric, 'credits', null::text, null::integer),
      ('credits_creator', 20, 14.99::numeric, 'credits', null::text, null::integer),
      ('job_search_pass_30d', 0, 7.99::numeric, 'entitlement', 'job-search-pass'::text, 30),
      ('student_pass_90d', 0, 14.99::numeric, 'entitlement', 'student-pass'::text, 90),
      ('all_access_pass_90d', 0, 24.99::numeric, 'entitlement', 'general-pass'::text, 90)
    ) as expected(sku, credit_quantity, price, product_type, pass_type, interval_days)
    join public.credit_products as actual on actual.sku = expected.sku
    where not actual.is_sandbox
      and actual.credit_quantity = expected.credit_quantity
      and actual.price = expected.price
      and actual.currency = 'USD'
      and actual.product_type = expected.product_type
      and actual.pass_type is not distinct from expected.pass_type
      and actual.interval_days is not distinct from expected.interval_days
  ) <> 6 then
    raise exception 'the six-product live PayPal catalog terms do not match the approved prices and quantities';
  end if;
  if exists (
    select 1 from public.credit_products
    where not is_sandbox and active and sku not in (
      'credits_single', 'credits_starter', 'credits_creator', 'job_search_pass_30d',
      'student_pass_90d', 'all_access_pass_90d'
    )
  ) then
    raise exception 'PDF/Image Plus and Seller Pro anchors must remain inactive';
  end if;

  update public.credit_products
  set active = true, catalog_status = 'approved', approved_at = now(), approved_by = v_approver,
      provider_price_id = null, updated_at = now()
  where not is_sandbox and price > 0 and sku in (
    'credits_single', 'credits_starter', 'credits_creator', 'job_search_pass_30d',
    'student_pass_90d', 'all_access_pass_90d'
  );
  get diagnostics v_updated = row_count;
  if v_updated <> 6 then
    raise exception 'the six-product live PayPal catalog is incomplete';
  end if;
  return v_updated;
end;
$$;

revoke all on function public.approve_live_paypal_catalog() from public, anon;
grant execute on function public.approve_live_paypal_catalog() to authenticated, service_role;

-- Keep the existing one-time PayPal order behavior. No subscription plan or
-- auto-renew record is created by this migration.
