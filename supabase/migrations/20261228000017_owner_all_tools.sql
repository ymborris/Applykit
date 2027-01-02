-- Confirmed-owner access to implemented, currently available tools.
-- Ordinary users continue through the existing credit/pass/provider functions.
-- Owner reservations use the existing zero-charge `free` authorization and do
-- not create credit ledger entries or fake credit balances.

create table if not exists public.owner_tool_catalog (
  tool text primary key references public.download_tool_scopes(tool) on delete cascade,
  label text not null,
  implemented boolean not null default true
);
alter table public.owner_tool_catalog enable row level security;
revoke all on public.owner_tool_catalog from public, anon, authenticated;
grant all on public.owner_tool_catalog to service_role;

insert into public.owner_tool_catalog (tool, label) values
  ('passport-full', 'Passport full download pack'),
  ('pdf-ocr-docx', 'OCR reviewed DOCX'),
  ('niche-report', 'Niche Finder Launch Report set'),
  ('seller-pack', 'Seller Studio pack'),
  ('brand-kit-expanded', 'Expanded Brand Kit'),
  ('cv-export', 'CV download'),
  ('cover-letter-export', 'Cover letter download'),
  ('application-bundle-export', 'CV + cover-letter ZIP'),
  ('seller-keyword-report', 'Seller Keyword report PDF'),
  ('flashcard-pdf', 'Printable flashcard deck PDF'),
  ('pdf-edit', 'Edited text-based PDF'),
  ('edit_pdf', 'Edit PDF / Find & Replace PDF'),
  ('translate_block', 'Translate & Text block')
on conflict (tool) do nothing;

-- Niche reports persist the download authorization alongside the report. Free
-- owner reservations must be representable there as well as in public.downloads.
alter table public.niche_launch_reports
  drop constraint if exists niche_launch_reports_authorization_type_check;
alter table public.niche_launch_reports
  add constraint niche_launch_reports_authorization_type_check
  check (authorization_type in ('credit', 'entitlement', 'free')) not valid;

create or replace function public.is_owner_user(p_user_id uuid)
returns boolean language sql stable security definer set search_path = public, auth
as $$
  select p_user_id is not null and exists (
    select 1 from public.admins as admin
    join auth.users as account on account.id = admin.user_id
    where admin.user_id = p_user_id and admin.role = 'owner'
      and account.email_confirmed_at is not null
  );
$$;
revoke all on function public.is_owner_user(uuid) from public, anon, authenticated;
grant execute on function public.is_owner_user(uuid) to service_role;

create or replace function public.owner_download_tool_allowed(p_user_id uuid, p_tool text)
returns boolean language sql stable security definer set search_path = public, auth
as $$
  select public.is_owner_user(p_user_id) and exists (
    select 1 from public.owner_tool_catalog as catalog
    join public.download_tool_scopes as scope on scope.tool = catalog.tool
    where catalog.tool = p_tool and catalog.implemented and scope.available
  );
$$;
revoke all on function public.owner_download_tool_allowed(uuid, text) from public, anon, authenticated;
grant execute on function public.owner_download_tool_allowed(uuid, text) to service_role;

-- Preserve the final ordinary implementations under private names. The public
-- names below are additive wrappers, so existing v2/bound RPC callers keep their
-- signatures and ordinary-user behavior.
do $migration$
begin
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'reserve_download_v3')
    and not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'reserve_download_v3_standard') then
    alter function public.reserve_download_v3(uuid, text, text, text, integer, integer, boolean)
      rename to reserve_download_v3_standard;
  end if;
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'reserve_application_bundle_v2')
    and not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'reserve_application_bundle_v2_standard') then
    alter function public.reserve_application_bundle_v2(uuid, text, boolean)
      rename to reserve_application_bundle_v2_standard;
  end if;
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'reserve_translate_block_v3')
    and not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'reserve_translate_block_v3_standard') then
    alter function public.reserve_translate_block_v3(uuid, integer, text, boolean)
      rename to reserve_translate_block_v3_standard;
  end if;
end
$migration$;

create or replace function public.reserve_owner_download_v3(
  p_user_id uuid,
  p_tool text,
  p_spec_slug text default null,
  p_idempotency_key text default null,
  p_unit_count integer default 1,
  p_page_count integer default null,
  p_quote boolean default false
) returns jsonb language plpgsql security definer set search_path = public, auth
as $$
declare
  v_scope public.download_tool_scopes%rowtype;
  v_download public.downloads%rowtype;
  v_download_id uuid;
  v_balance integer;
  v_credit_cost integer;
  v_credit_cost_numeric numeric;
begin
  if p_user_id is null then raise exception 'user is required'; end if;
  if not public.owner_download_tool_allowed(p_user_id, p_tool) then
    raise exception 'owner access is not available for this tool';
  end if;
  select * into v_scope from public.download_tool_scopes where tool = p_tool;
  if not found or not v_scope.available then raise exception 'this paid output is not available yet'; end if;
  if p_tool = 'translate_block' then
    raise exception 'Translate requires the character-bound reservation RPC';
  end if;
  if p_tool = 'application-bundle-export' then
    raise exception 'application bundle downloads require reserve_application_bundle_v2';
  end if;
  -- Keep the same document and unit validation as the ordinary reservation.
  if p_unit_count is null or p_unit_count < 1
    or (v_scope.max_unit_count is not null and p_unit_count > v_scope.max_unit_count) then
    raise exception 'invalid unit count for this download tool';
  end if;
  if v_scope.pricing_mode = 'per_page_block' then
    if p_unit_count <> 1 or p_page_count is null or p_page_count < 1
      or p_page_count > coalesce(v_scope.max_page_count, 2147483647)
      or v_scope.page_block_size is null or v_scope.page_block_size < 1 then
      raise exception 'invalid page or word block count';
    end if;
  elsif p_page_count is not null then
    raise exception 'page or word count is only valid for block-priced exports';
  end if;
  if v_scope.requires_spec then
    if p_spec_slug is null or not exists (
      select 1 from public.photo_specs
      where slug = p_spec_slug and verification_status = 'verified'
        and launch_enabled and coalesce(conflicts, '[]'::jsonb) = '[]'::jsonb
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
  select coalesce((select current_balance from public.credit_balances where user_id = p_user_id), 0)
    into v_balance;

  if coalesce(p_quote, false) then
    return jsonb_build_object(
      'quote', true, 'tool', p_tool, 'label', v_scope.label,
      'authorizationType', 'free', 'creditCost', v_credit_cost,
      'chargeCreditCost', 0, 'balance', coalesce(v_balance, 0),
      'balanceAfter', coalesce(v_balance, 0), 'sufficient', true,
      'entitlementId', null, 'passType', 'owner', 'unitCount', p_unit_count,
      'pageCount', case when v_scope.input_kind = 'pages' then p_page_count else null end,
      'wordCount', case when v_scope.input_kind = 'words' then p_page_count else null end,
      'capFallback', false, 'ledgerReason', 'owner_all_tools', 'capKey', null,
      'owner', true
    );
  end if;

  if p_idempotency_key is null or p_idempotency_key !~ '^[A-Za-z0-9:_-]{8,200}$' then
    raise exception 'a valid idempotency key is required';
  end if;
  perform pg_advisory_xact_lock(hashtext('applykit:download-v2'), hashtext(p_idempotency_key));
  select * into v_download from public.downloads where idempotency_key = p_idempotency_key;
  if found then
    if v_download.user_id is distinct from p_user_id then
      raise exception 'download idempotency key belongs to another user';
    end if;
    if v_download.tool is distinct from p_tool
      or v_download.spec_slug is distinct from p_spec_slug
      or v_download.unit_count is distinct from p_unit_count
      or v_download.page_count is distinct from p_page_count
      or v_download.input_kind is distinct from v_scope.input_kind then
      raise exception 'download idempotency key belongs to a different tool, specification, or unit count';
    end if;
    select coalesce((select current_balance from public.credit_balances where user_id = p_user_id), 0)
      into v_balance;
    return jsonb_build_object(
      'downloadId', v_download.id, 'status', v_download.status,
      'authorizationType', v_download.authorization_type,
      'balance', coalesce(v_balance, 0), 'balanceAfter', coalesce(v_balance, 0),
      'sufficient', true, 'entitlementId', null,
      'creditCost', v_download.credit_cost,
      'chargeCreditCost', case when v_download.authorization_type = 'credit' then v_download.credit_cost else 0 end,
      'unitCount', v_download.unit_count,
      'pageCount', case when v_download.input_kind = 'pages' then v_download.page_count else null end,
      'wordCount', case when v_download.input_kind = 'words' then v_download.page_count else null end,
      'passType', v_download.pass_type, 'capFallback', coalesce(v_download.cap_fallback, false),
      'ledgerReason', case when v_download.authorization_type = 'credit' then 'download' else 'owner_all_tools' end,
      'capKey', v_download.cap_key, 'owner', v_download.authorization_type = 'free' and v_download.pass_type = 'owner'
    );
  end if;

  v_download_id := gen_random_uuid();
  insert into public.downloads (
    id, user_id, spec_slug, tool, preview_or_full, status, authorization_type,
    idempotency_key, unit_count, page_count, credit_cost, pass_type, input_kind,
    cap_fallback, cap_key, cap_period_start, cap_blocks
  ) values (
    v_download_id, p_user_id, p_spec_slug, p_tool, 'full', 'reserved', 'free',
    p_idempotency_key, p_unit_count, p_page_count, v_credit_cost, 'owner', v_scope.input_kind,
    false, null, null, null
  );
  return jsonb_build_object(
    'downloadId', v_download_id, 'status', 'reserved', 'authorizationType', 'free',
    'balance', coalesce(v_balance, 0), 'balanceAfter', coalesce(v_balance, 0),
    'sufficient', true, 'entitlementId', null, 'creditCost', v_credit_cost,
    'chargeCreditCost', 0, 'unitCount', p_unit_count,
    'pageCount', case when v_scope.input_kind = 'pages' then p_page_count else null end,
    'wordCount', case when v_scope.input_kind = 'words' then p_page_count else null end,
    'passType', 'owner', 'capFallback', false, 'ledgerReason', 'owner_all_tools',
    'capKey', null, 'owner', true
  );
end;
$$;
revoke all on function public.reserve_owner_download_v3(uuid, text, text, text, integer, integer, boolean) from public, anon, authenticated;
grant execute on function public.reserve_owner_download_v3(uuid, text, text, text, integer, integer, boolean) to service_role;

create or replace function public.reserve_download_v3(
  p_user_id uuid, p_tool text, p_spec_slug text default null,
  p_idempotency_key text default null, p_unit_count integer default 1,
  p_page_count integer default null, p_quote boolean default false
) returns jsonb language plpgsql security definer set search_path = public, auth
as $$
begin
  if public.owner_download_tool_allowed(p_user_id, p_tool) then
    return public.reserve_owner_download_v3(
      p_user_id, p_tool, p_spec_slug, p_idempotency_key, p_unit_count, p_page_count, p_quote
    );
  end if;
  return public.reserve_download_v3_standard(
    p_user_id, p_tool, p_spec_slug, p_idempotency_key, p_unit_count, p_page_count, p_quote
  );
end;
$$;
revoke all on function public.reserve_download_v3(uuid, text, text, text, integer, integer, boolean) from public, anon, authenticated;
grant execute on function public.reserve_download_v3(uuid, text, text, text, integer, integer, boolean) to service_role;

create or replace function public.reserve_owner_translate_block_v3(
  p_user_id uuid,
  p_character_count integer,
  p_idempotency_key text default null,
  p_quote boolean default false
) returns jsonb language plpgsql security definer set search_path = public, auth
as $$
declare
  v_scope public.download_tool_scopes%rowtype;
  v_control public.provider_unit_controls%rowtype;
  v_download public.downloads%rowtype;
  v_download_id uuid;
  v_balance integer;
  v_blocks integer;
  v_credit_cost integer;
begin
  if p_user_id is null then raise exception 'user is required'; end if;
  if not public.owner_download_tool_allowed(p_user_id, 'translate_block') then
    raise exception 'owner access is not available for this tool';
  end if;
  if p_character_count is null or p_character_count < 1 or p_character_count > 100000 then
    raise exception 'invalid Unicode character count';
  end if;
  -- Provider activation and measured-cost controls remain mandatory for owners.
  perform public.assert_translate_block_active('translate_block');
  select * into v_scope from public.download_tool_scopes where tool = 'translate_block';
  select * into v_control from public.provider_unit_controls where unit = 'translate_block';
  v_blocks := ceil(p_character_count::numeric / 10000);
  v_credit_cost := v_control.credit_cost * v_blocks;
  if v_credit_cost < 1 then raise exception 'invalid Translate credit cost'; end if;
  select coalesce((select current_balance from public.credit_balances where user_id = p_user_id), 0)
    into v_balance;

  if coalesce(p_quote, false) then
    return jsonb_build_object(
      'quote', true, 'tool', 'translate_block', 'label', v_scope.label,
      'authorizationType', 'free', 'creditCost', v_credit_cost,
      'chargeCreditCost', 0, 'balance', coalesce(v_balance, 0),
      'balanceAfter', coalesce(v_balance, 0), 'sufficient', true,
      'entitlementId', null, 'passType', 'owner', 'unitCount', 1,
      'characterCount', p_character_count, 'blocks', v_blocks,
      'capFallback', false, 'ledgerReason', 'owner_all_tools', 'capKey', null,
      'owner', true
    );
  end if;
  if p_idempotency_key is null or p_idempotency_key !~ '^[A-Za-z0-9:_-]{8,200}$' then
    raise exception 'a valid idempotency key is required';
  end if;
  perform pg_advisory_xact_lock(hashtext('applykit:download-v2'), hashtext(p_idempotency_key));
  select * into v_download from public.downloads where idempotency_key = p_idempotency_key;
  if found then
    if v_download.user_id is distinct from p_user_id then
      raise exception 'download idempotency key belongs to another user';
    end if;
    if v_download.tool is distinct from 'translate_block'
      or v_download.character_count is distinct from p_character_count then
      raise exception 'download idempotency key belongs to a different source';
    end if;
    select coalesce((select current_balance from public.credit_balances where user_id = p_user_id), 0)
      into v_balance;
    return jsonb_build_object(
      'downloadId', v_download.id, 'status', v_download.status,
      'authorizationType', v_download.authorization_type, 'balance', coalesce(v_balance, 0),
      'balanceAfter', coalesce(v_balance, 0), 'sufficient', true,
      'creditCost', v_download.credit_cost,
      'chargeCreditCost', case when v_download.authorization_type = 'credit' then v_download.credit_cost else 0 end,
      'characterCount', v_download.character_count, 'blocks', ceil(v_download.character_count::numeric / 10000),
      'passType', v_download.pass_type, 'capFallback', coalesce(v_download.cap_fallback, false),
      'ledgerReason', case when v_download.authorization_type = 'credit' then 'download' else 'owner_all_tools' end,
      'owner', v_download.authorization_type = 'free' and v_download.pass_type = 'owner'
    );
  end if;

  v_download_id := gen_random_uuid();
  insert into public.downloads (
    id, user_id, tool, preview_or_full, status, authorization_type, idempotency_key,
    unit_count, page_count, character_count, input_kind, credit_cost, pass_type,
    cap_fallback, cap_key, cap_period_start, cap_blocks
  ) values (
    v_download_id, p_user_id, 'translate_block', 'full', 'reserved', 'free',
    p_idempotency_key, 1, null, p_character_count, 'characters', v_credit_cost, 'owner',
    false, null, null, null
  );
  return jsonb_build_object(
    'downloadId', v_download_id, 'status', 'reserved', 'authorizationType', 'free',
    'balance', coalesce(v_balance, 0), 'balanceAfter', coalesce(v_balance, 0),
    'sufficient', true, 'entitlementId', null, 'creditCost', v_credit_cost,
    'chargeCreditCost', 0, 'unitCount', 1, 'characterCount', p_character_count,
    'blocks', v_blocks, 'passType', 'owner', 'capFallback', false,
    'ledgerReason', 'owner_all_tools', 'capKey', null, 'owner', true
  );
end;
$$;
revoke all on function public.reserve_owner_translate_block_v3(uuid, integer, text, boolean) from public, anon, authenticated;
grant execute on function public.reserve_owner_translate_block_v3(uuid, integer, text, boolean) to service_role;

create or replace function public.reserve_translate_block_v3(
  p_user_id uuid, p_character_count integer,
  p_idempotency_key text default null, p_quote boolean default false
) returns jsonb language plpgsql security definer set search_path = public, auth
as $$
begin
  if public.owner_download_tool_allowed(p_user_id, 'translate_block') then
    return public.reserve_owner_translate_block_v3(
      p_user_id, p_character_count, p_idempotency_key, p_quote
    );
  end if;
  return public.reserve_translate_block_v3_standard(
    p_user_id, p_character_count, p_idempotency_key, p_quote
  );
end;
$$;
revoke all on function public.reserve_translate_block_v3(uuid, integer, text, boolean) from public, anon, authenticated;
grant execute on function public.reserve_translate_block_v3(uuid, integer, text, boolean) to service_role;

-- The standard bundle function already owns atomic child/parent reservations and
-- idempotency. For owners its child quotes are now `free`; reconcile the parent
-- JSON so the displayed charge is also zero instead of treating free as credit.
create or replace function public.reserve_application_bundle_v2(
  p_user_id uuid, p_idempotency_key text default null, p_quote boolean default false
) returns jsonb language plpgsql security definer set search_path = public, auth
as $$
declare
  v_result jsonb;
  v_existing public.application_bundle_reservations%rowtype;
  v_cv public.downloads%rowtype;
  v_cover public.downloads%rowtype;
  v_cv_auth text;
  v_cover_auth text;
  v_cv_cost integer;
  v_cover_cost integer;
  v_cv_pass text;
  v_cover_pass text;
  v_due integer;
  v_balance integer;
  v_authorization text;
  v_pass text;
  v_sufficient boolean;
begin
  if not public.owner_download_tool_allowed(p_user_id, 'application-bundle-export') then
    return public.reserve_application_bundle_v2_standard(p_user_id, p_idempotency_key, p_quote);
  end if;
  v_result := public.reserve_application_bundle_v2_standard(p_user_id, p_idempotency_key, p_quote);
  if v_result is null then return v_result; end if;

  if coalesce(p_quote, false) then
    v_cv_auth := v_result->'documents'->0->>'authorizationType';
    v_cover_auth := v_result->'documents'->1->>'authorizationType';
    v_cv_cost := coalesce((v_result->'documents'->0->>'creditCost')::integer, 0);
    v_cover_cost := coalesce((v_result->'documents'->1->>'creditCost')::integer, 0);
    v_cv_pass := v_result->'documents'->0->>'passType';
    v_cover_pass := v_result->'documents'->1->>'passType';
  else
    select * into v_existing from public.application_bundle_reservations
      where idempotency_key = p_idempotency_key;
    if not found then return v_result; end if;
    select * into v_cv from public.downloads where id = v_existing.cv_download_id;
    select * into v_cover from public.downloads where id = v_existing.cover_download_id;
    if not found or v_cv.id is null or v_cover.id is null then
      raise exception 'bundle document reservation is missing';
    end if;
    v_cv_auth := v_cv.authorization_type;
    v_cover_auth := v_cover.authorization_type;
    v_cv_cost := v_cv.credit_cost;
    v_cover_cost := v_cover.credit_cost;
    v_cv_pass := v_cv.pass_type;
    v_cover_pass := v_cover.pass_type;
  end if;

  v_due := (case when v_cv_auth = 'credit' then v_cv_cost else 0 end)
    + (case when v_cover_auth = 'credit' then v_cover_cost else 0 end);
  v_balance := coalesce((v_result->>'balance')::integer,
    (select current_balance from public.credit_balances where user_id = p_user_id), 0);
  v_authorization := case
    when v_cv_auth = 'free' and v_cover_auth = 'free' then 'free'
    when v_due = 0 then 'entitlement' else 'credit' end;
  v_pass := case
    when v_authorization = 'free' and v_cv_pass = 'owner' and v_cover_pass = 'owner' then 'owner'
    when v_authorization = 'free' then coalesce(v_cv_pass, v_cover_pass)
    when v_due = 0 then coalesce(v_cv_pass, v_cover_pass)
    else null end;
  v_sufficient := case when coalesce(p_quote, false)
    then v_due = 0 or v_balance >= v_due else true end;

  v_result := jsonb_set(v_result, '{authorizationType}', to_jsonb(v_authorization), true);
  v_result := jsonb_set(v_result, '{chargeCreditCost}', to_jsonb(v_due), true);
  v_result := jsonb_set(v_result, '{balance}', to_jsonb(v_balance), true);
  v_result := jsonb_set(v_result, '{balanceAfter}', to_jsonb(case when coalesce(p_quote, false) and not v_sufficient then null else v_balance - case when coalesce(p_quote, false) then v_due else 0 end end), true);
  v_result := jsonb_set(v_result, '{sufficient}', to_jsonb(v_sufficient), true);
  v_result := jsonb_set(v_result, '{passType}', to_jsonb(v_pass), true);
  v_result := jsonb_set(v_result, '{owner}', to_jsonb(v_authorization = 'free' and v_pass = 'owner'), true);
  if v_authorization = 'free' and v_pass = 'owner' then
    v_result := jsonb_set(v_result, '{ledgerReason}', to_jsonb('owner_all_tools'::text), true);
  end if;
  return v_result;
end;
$$;
revoke all on function public.reserve_application_bundle_v2(uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.reserve_application_bundle_v2(uuid, text, boolean) to service_role;
