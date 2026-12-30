-- ApplyKit-only Pricing v2 sandbox activation and scoped paid-export authorization.
-- Positive-price anchors remain inactive. Mock sandbox products are zero-price test data.
-- This file is local until separately approved and applied to ApplyKit only.

alter table public.downloads add column if not exists unit_count integer not null default 1;
alter table public.downloads add column if not exists page_count integer;
alter table public.downloads add column if not exists credit_cost integer not null default 1;
alter table public.downloads add column if not exists pass_type text;

create table if not exists public.download_tool_scopes (
  tool text primary key,
  label text not null,
  pricing_mode text not null check (pricing_mode in ('per_unit', 'per_pack', 'per_page_block')),
  credit_cost integer not null check (credit_cost > 0),
  page_block_size integer,
  max_unit_count integer not null check (max_unit_count > 0),
  max_page_count integer,
  allowed_pass_types text[] not null default '{}'::text[],
  requires_spec boolean not null default false,
  available boolean not null default true
);
alter table public.download_tool_scopes add column if not exists max_page_count integer;
alter table public.download_tool_scopes enable row level security;
revoke all on table public.download_tool_scopes from public, anon, authenticated;
grant select on table public.download_tool_scopes to service_role;

-- There is deliberately no standalone visual ZIP product. Reviewed visual
-- elements are included only in the paid OCR DOCX; OCR text stays free.
insert into public.download_tool_scopes (
  tool, label, pricing_mode, credit_cost, page_block_size, max_unit_count,
  max_page_count, allowed_pass_types, requires_spec, available
) values
  ('passport-full', 'Passport full download pack', 'per_pack', 1, null, 1, null, array['job-search-pass'], true, true),
  ('ai-background-full', 'AI background-removal full-resolution image', 'per_unit', 1, null, 1, null, array['job-search-pass'], false, false),
  ('ai-background-batch', 'Future AI batch background removal', 'per_unit', 1, null, 2147483647, null, '{}'::text[], false, false),
  ('pdf-ocr-docx', 'OCR reviewed DOCX', 'per_page_block', 1, 10, 1, 2147483647, array['job-search-pass'], false, true),
  ('niche-report', 'Niche Finder Launch Report set', 'per_pack', 1, null, 1, null, array['seller-pro'], false, true),
  ('seller-pack', 'Seller Studio pack', 'per_pack', 1, null, 20, null, array['seller-pro'], false, true),
  ('brand-kit-expanded', 'Expanded Brand Kit', 'per_pack', 1, null, 1, null, array['seller-pro'], false, true),
  ('cv-export', 'Advanced CV export', 'per_pack', 1, null, 1, null, array['job-search-pass'], false, true),
  ('cover-letter-export', 'Advanced cover-letter export', 'per_pack', 1, null, 1, null, array['job-search-pass'], false, true),
  ('application-bundle-export', 'Advanced application bundle', 'per_pack', 1, null, 1, null, array['job-search-pass'], false, true)
on conflict (tool) do update set
  label = excluded.label,
  pricing_mode = excluded.pricing_mode,
  credit_cost = excluded.credit_cost,
  page_block_size = excluded.page_block_size,
  max_unit_count = excluded.max_unit_count,
  max_page_count = excluded.max_page_count,
  allowed_pass_types = excluded.allowed_pass_types,
  requires_spec = excluded.requires_spec,
  available = excluded.available;

-- The static catalog and database compliance gate describe the same six records.
-- These are insert-only seeds: an administrator's later review or a local edit
-- must not be overwritten by a migration replay. Reference-only records have no
-- crop/resize operation and can never be exported, even with credits or a pass.
insert into public.photo_specs (
  slug, country_code, category, category_label, document_channel,
  verification_status, launch_enabled, requirements, official_source_url,
  last_verified_date, conflicts, disclaimer
) values
  ('us-nonimmigrant-visa', 'US', 'nonimmigrant_visa', 'U.S. nonimmigrant visa — DS-160/DS-1648 digital upload', 'digital_upload', 'verified', true,
   '{"allowedOperations":["crop","resize"],"referenceOnly":false}'::jsonb,
   'https://travel.state.gov/content/travel/en/us-visas/visa-information-resources/photos/digital-image-requirements.html', date '2026-12-28', '[]'::jsonb,
   'ApplyKit helps with sizing and formatting. The issuing authority makes the final decision.'),
  ('canada-iec-work-permit', 'CA', 'iec_work_permit', 'Canada IEC — work permit digital photo', 'digital_upload', 'verified', true,
   '{"allowedOperations":[],"referenceOnly":true}'::jsonb,
   'https://www.canada.ca/en/immigration-refugees-citizenship/services/work-canada/iec/apply-work-permit.html', date '2026-12-28', '[]'::jsonb,
   'ApplyKit helps with sizing and formatting. The issuing authority makes the final decision.'),
  ('canada-passport-online', 'CA', 'passport_online', 'Canadian passport — online renewal digital photo', 'digital_upload', 'verified', true,
   '{"allowedOperations":[],"referenceOnly":true}'::jsonb,
   'https://www.canada.ca/en/immigration-refugees-citizenship/services/canadian-passports/photos.html', date '2026-12-28', '[]'::jsonb,
   'ApplyKit helps with sizing and formatting. The issuing authority makes the final decision.'),
  ('canada-passport-paper', 'CA', 'passport_paper', 'Canadian passport — paper application photo', 'paper_print', 'verified', true,
   '{"allowedOperations":[],"referenceOnly":true}'::jsonb,
   'https://www.canada.ca/en/immigration-refugees-citizenship/services/canadian-passports/photos.html', date '2026-12-28', '[]'::jsonb,
   'ApplyKit helps with sizing and formatting. The issuing authority makes the final decision.'),
  ('uk-passport-online', 'GB', 'passport_online', 'UK passport — online digital photo', 'digital_upload', 'conflict', true,
   '{"allowedOperations":[],"referenceOnly":true}'::jsonb,
   'https://www.gov.uk/photos-for-passports', date '2026-12-28',
   '["Customer unaltered-photo guidance conflicts with examiner guidance"]'::jsonb,
   'ApplyKit helps with sizing and formatting. The issuing authority makes the final decision.'),
  ('uk-visa-permission', 'GB', 'visa_permission', 'UK visa or permission — digital face photo', 'digital_upload', 'conflict', true,
   '{"allowedOperations":[],"referenceOnly":true}'::jsonb,
   'https://www.gov.uk/guidance/how-to-take-a-photo-for-a-visa-application-or-permission', date '2026-12-28',
   '["Customer unaltered-photo guidance conflicts with examiner guidance"]'::jsonb,
   'ApplyKit helps with sizing and formatting. The issuing authority makes the final decision.')
on conflict (slug) do nothing;

-- Sandbox checkout uses zero-price rows. Existing pending orders keep their
-- immutable snapshots; deactivating an old test SKU does not invalidate them.
-- Seller Pro remains a future live product and has no sandbox checkout SKU.
update public.credit_products set active = false where sku = 'sandbox_credits_4';
insert into public.credit_products (
  sku, credit_quantity, price, currency, active, provider_price_id, is_sandbox,
  product_type, pass_type, interval_days, name, sort_order, catalog_status,
  approved_at, approved_by
) values
  ('sandbox_photo_credit', 1, 0.00, 'USD', true, null, true, 'credits', null, null, 'Single credit — sandbox', 10, 'sandbox', null, null),
  ('sandbox_credits_starter', 5, 0.00, 'USD', true, null, true, 'credits', null, null, 'Starter credit pack — sandbox', 20, 'sandbox', null, null),
  ('sandbox_credits_creator', 20, 0.00, 'USD', true, null, true, 'credits', null, null, 'Creator credit pack — sandbox', 30, 'sandbox', null, null),
  ('sandbox_job_search_pass', 0, 0.00, 'USD', true, null, true, 'entitlement', 'job-search-pass', 30, 'Job Search Pass — 30 days (sandbox)', 40, 'sandbox', null, null),
  ('sandbox_student_pass_90d', 0, 0.00, 'USD', true, null, true, 'entitlement', 'student-pass', 90, 'Student Pass — 90 days (sandbox)', 94, 'sandbox', null, null),
  ('sandbox_all_access_pass_90d', 0, 0.00, 'USD', true, null, true, 'entitlement', 'general-pass', 90, 'General / All Access — 90 days (sandbox)', 95, 'sandbox', null, null)
on conflict (sku) do update set
  credit_quantity = excluded.credit_quantity,
  price = 0,
  currency = 'USD',
  active = true,
  provider_price_id = null,
  is_sandbox = true,
  product_type = excluded.product_type,
  pass_type = excluded.pass_type,
  interval_days = excluded.interval_days,
  name = excluded.name,
  sort_order = excluded.sort_order,
  catalog_status = 'sandbox',
  approved_at = null,
  approved_by = null,
  updated_at = now();

-- Keep the four future subscription anchors inactive. The six one-time
-- products remain draft/unapproved until the confirmed owner approves them;
-- an already approved row is never silently reset by a migration replay.
update public.credit_products
set active = false, catalog_status = 'price_anchor', approved_at = null,
    approved_by = null, provider_price_id = null, updated_at = now()
where sku in (
  'pdf_image_plus_monthly', 'pdf_image_plus_yearly',
  'seller_pro_monthly', 'seller_pro_yearly'
);
update public.credit_products
set active = false, catalog_status = 'draft', approved_at = null,
    approved_by = null, provider_price_id = null, updated_at = now()
where sku in (
  'credits_single', 'credits_starter', 'credits_creator', 'job_search_pass_30d',
  'student_pass_90d', 'all_access_pass_90d'
) and catalog_status <> 'approved';

-- One welcome credit per ApplyKit account. The idempotency key makes retries and
-- migration replays safe; ordinary credits never expire.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  insert into public.profiles(id) values (new.id) on conflict (id) do nothing;
  perform public.apply_credit_entry(
    new.id, 1, 'welcome', 'account', new.id::text, 'welcome_credit:' || new.id::text
  );
  return new;
end;
$$;

do $$
declare
  v_user_id uuid;
begin
  for v_user_id in select id from auth.users loop
    insert into public.profiles(id) values (v_user_id) on conflict (id) do nothing;
    perform public.apply_credit_entry(
      v_user_id, 1, 'welcome', 'account', v_user_id::text, 'welcome_credit:' || v_user_id::text
    );
  end loop;
end;
$$;

-- Scoped atomic reservation. The browser supplies only tool, specification,
-- idempotency key, and unit counts. The database computes the charge and only
-- selects an entitlement explicitly allowed for that tool.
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
security definer
set search_path = public
as $$
declare
  v_scope public.download_tool_scopes%rowtype;
  v_download public.downloads%rowtype;
  v_entitlement public.entitlements%rowtype;
  v_download_id uuid;
  v_credit_entry_id uuid;
  v_balance integer;
  v_credit_cost integer;
  v_credit_cost_numeric numeric;
  v_authorization text;
  v_pass_type text;
  v_first_free boolean;
begin
  if p_user_id is null then raise exception 'user is required'; end if;
  select * into v_scope from public.download_tool_scopes where tool = p_tool;
  if not found then raise exception 'unsupported download tool'; end if;
  if not v_scope.available then raise exception 'this paid output is not available yet'; end if;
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

  -- Compliance is checked before either credits or an entitlement can authorize
  -- an export. In particular, reference-only and conflicted specs stay blocked.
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
  if p_idempotency_key is null or p_idempotency_key !~ '^[A-Za-z0-9:_-]{8,200}$' then
    raise exception 'a valid idempotency key is required';
  end if;

  -- A download has no purchase row to lock, so serialize its idempotency key
  -- explicitly before the existence check and reservation insert.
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
    select current_balance into v_balance from public.credit_balances where user_id = p_user_id;
    return jsonb_build_object(
      'downloadId', v_download.id, 'status', v_download.status,
      'authorizationType', v_download.authorization_type,
      'balance', coalesce(v_balance, 0), 'entitlementId', null,
      'creditCost', v_download.credit_cost, 'unitCount', v_download.unit_count,
      'pageCount', v_download.page_count, 'passType', v_download.pass_type
    );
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

  -- The first CV and first cover letter are free per account. The per-user/tool
  -- lock makes concurrent first reservations atomic: a reserved or consumed
  -- first export claims the free slot; a released reservation does not.
  v_first_free := false;
  if p_tool in ('cv-export', 'cover-letter-export') then
    perform pg_advisory_xact_lock(
      hashtext('applykit:first-free'), hashtext(p_user_id::text || ':' || p_tool)
    );
    select not exists (
      select 1 from public.downloads
      where user_id = p_user_id and tool = p_tool and status in ('reserved', 'consumed')
    ) into v_first_free;
  end if;

  if not v_first_free then
    select * into v_entitlement from public.entitlements
    where user_id = p_user_id and status = 'active'
      and product_pass_type = any(coalesce(v_scope.allowed_pass_types, '{}'::text[]))
      and (ends_at is null or ends_at > now())
    order by ends_at desc nulls last limit 1 for update;
  end if;

  v_pass_type := null;
  if v_first_free then
    v_authorization := 'free';
    v_credit_cost := 0;
  elsif v_entitlement.id is not null then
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
    if v_credit_cost < 1 then raise exception 'invalid download credit cost'; end if;
    v_balance := public.apply_credit_entry(
      p_user_id, -v_credit_cost, 'download', 'download', v_download_id::text,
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
    'balance', coalesce(v_balance, 0), 'entitlementId', v_entitlement.id,
    'creditCost', v_credit_cost, 'unitCount', p_unit_count, 'pageCount', p_page_count,
    'passType', v_pass_type
  );
end;
$$;

revoke all on function public.reserve_download_v2(uuid, text, text, text, integer, integer) from public, anon, authenticated;
grant execute on function public.reserve_download_v2(uuid, text, text, text, integer, integer) to service_role;

-- Backwards-compatible legacy entry point for non-OCR tools. OCR must now send
-- its actual page count through reserve_download_v2; never invent a one-page
-- charge. Unknown or unavailable tools are rejected by the scoped function.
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
begin
  if p_credit_cost is distinct from 1 then raise exception 'download credit cost is fixed by the server'; end if;
  if p_tool = 'pdf-ocr-docx' then
    raise exception 'OCR exports require the actual page count through reserve_download_v2';
  end if;
  return public.reserve_download_v2(p_user_id, p_tool, p_spec_slug, p_idempotency_key, 1, null);
end;
$$;

revoke all on function public.reserve_download(uuid, text, text, text, integer) from public, anon, authenticated;
grant execute on function public.reserve_download(uuid, text, text, text, integer) to service_role;
