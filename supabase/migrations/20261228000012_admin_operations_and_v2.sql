-- ApplyKit owner operations, email access grants, and final v2 pass/catalog rules.
-- Apply after migrations 000007 through 000011 to ApplyKit only. This file does
-- not change MarketLift, Netlify credentials, provider secrets, users, or roles.

-- Page and word blocks share the legacy integer column internally, but the
-- public quote/reservation JSON always names the actual unit. New scopes are
-- explicit so a browser can never turn words into pages or vice versa.
alter table public.download_tool_scopes add column if not exists input_kind text not null default 'pages';
alter table public.downloads add column if not exists input_kind text not null default 'pages';
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'download_tool_scopes_input_kind_check') then
    alter table public.download_tool_scopes
      add constraint download_tool_scopes_input_kind_check check (input_kind in ('pages', 'words'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'downloads_input_kind_check') then
    alter table public.downloads
      add constraint downloads_input_kind_check check (input_kind in ('pages', 'words'));
  end if;
end;
$$;
update public.download_tool_scopes
set input_kind = 'words'
where tool in ('plagiarism-report', 'ai-essay', 'advanced-grammar', 'ai-summary', 'ai-flashcards', 'ai-practice-test', 'paraphraser');

-- Exactly six one-time products share the confirmed-owner approval pipeline.
-- Student and General are sellable-pending-approval, never permanent anchors.
-- Only PDF/Image Plus and Seller Pro remain inactive subscription anchors.
insert into public.credit_products (
  sku, credit_quantity, price, currency, active, provider_price_id, is_sandbox,
  product_type, pass_type, interval_days, name, sort_order, catalog_status,
  approved_at, approved_by
) values
  ('student_pass_90d', 0, 14.99, 'USD', false, null, false, 'entitlement',
   'student-pass', 90, 'Student Pass — 90 days', 94, 'draft', null, null),
  ('all_access_pass_90d', 0, 24.99, 'USD', false, null, false, 'entitlement',
   'general-pass', 90, 'General / All Access — 90 days', 95, 'draft', null, null)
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

update public.credit_products
set active = false, catalog_status = 'draft', approved_at = null,
    approved_by = null, provider_price_id = null, updated_at = now()
where sku in (
  'credits_single', 'credits_starter', 'credits_creator', 'job_search_pass_30d',
  'student_pass_90d', 'all_access_pass_90d'
) and catalog_status <> 'approved';

update public.credit_products
set active = false, catalog_status = 'price_anchor', approved_at = null,
    approved_by = null, provider_price_id = null, updated_at = now()
where sku in (
  'pdf_image_plus_monthly', 'pdf_image_plus_yearly',
  'seller_pro_monthly', 'seller_pro_yearly'
);

-- Close the legacy broad admin catalog-write path. Authenticated users keep
-- catalog reads, but all live-product mutations must use the confirmed-owner
-- RPCs below; service_role retains the trusted administrative privileges.
drop policy if exists "products_admin_write" on public.credit_products;
revoke insert, update, delete on public.credit_products from public, anon, authenticated;
grant select on public.credit_products to authenticated;
grant all on public.credit_products to service_role;

-- Pass scope is an allowlist with General as the union of Job, Student, and
-- Seller coverage. Student does not cover passport/CV/seller/niche outputs.
-- Provider-backed rows remain unavailable until their measured-cost spikes pass.
update public.download_tool_scopes
set allowed_pass_types = case
  when tool in (
    'passport-full', 'ai-background-full', 'cv-export',
    'cover-letter-export', 'application-bundle-export'
  ) then array['job-search-pass', 'general-pass']
  when tool in (
    'pdf-ocr-docx', 'advanced-grammar', 'pdf-edit', 'edit_pdf', 'translate_block'
  ) then array['job-search-pass', 'student-pass', 'general-pass']
  when tool in (
    'plagiarism-report', 'ai-essay', 'ai-summary', 'ai-flashcards',
    'ai-practice-test', 'paraphraser', 'flashcard-pdf'
  ) then array['student-pass', 'general-pass']
  when tool in (
    'niche-report', 'seller-pack', 'brand-kit-expanded',
    'seller-keyword-report', 'ai-background-batch'
  ) then array['seller-pro', 'general-pass']
  else '{}'::text[]
end;

-- Complete the v2 output catalog. Provider-backed rows start unavailable and
-- remain so until their measured-cost spike and owner activation are recorded.
insert into public.download_tool_scopes (
  tool, label, pricing_mode, credit_cost, page_block_size, max_unit_count,
  max_page_count, allowed_pass_types, requires_spec, available, input_kind
) values
  ('seller-keyword-report', 'Seller Keyword report PDF', 'per_pack', 1, null, 1, null, array['seller-pro'], false, true, 'pages'),
  ('flashcard-pdf', 'Printable flashcard deck PDF', 'per_pack', 1, null, 1, null, '{}'::text[], false, true, 'pages'),
  ('pdf-edit', 'Edited text-based PDF', 'per_page_block', 1, 50, 1, 50, '{}'::text[], false, true, 'pages'),
  ('translate-pdf', 'Translated PDF', 'per_page_block', 2, 10, 1, 2147483647, '{}'::text[], false, false, 'pages'),
  ('plagiarism-report', 'Full web-similarity report', 'per_page_block', 1, 3000, 1, 2147483647, '{}'::text[], false, false, 'words'),
  ('ai-essay', 'AI Essay Writer', 'per_page_block', 1, 2000, 1, 2000, '{}'::text[], false, false, 'words'),
  ('advanced-grammar', 'Advanced Grammar rewrite', 'per_page_block', 1, 2000, 1, 2000, '{}'::text[], false, false, 'words'),
  ('ai-summary', 'AI Summary of document', 'per_page_block', 1, 5000, 1, 5000, '{}'::text[], false, false, 'words'),
  ('ai-flashcards', 'AI Flashcards from long source', 'per_page_block', 1, 5000, 1, 5000, '{}'::text[], false, false, 'words'),
  ('ai-practice-test', 'AI Practice Test from long source', 'per_page_block', 1, 5000, 1, 5000, '{}'::text[], false, false, 'words'),
  ('paraphraser', 'Paraphraser (Phase 2)', 'per_page_block', 1, 1000, 1, 1000, '{}'::text[], false, false, 'words')
on conflict (tool) do update set
  label = excluded.label,
  pricing_mode = excluded.pricing_mode,
  credit_cost = excluded.credit_cost,
  page_block_size = excluded.page_block_size,
  max_unit_count = excluded.max_unit_count,
  max_page_count = excluded.max_page_count,
  allowed_pass_types = excluded.allowed_pass_types,
  requires_spec = excluded.requires_spec,
  available = excluded.available,
  input_kind = excluded.input_kind;

-- Reapply the final matrix after the catalog upsert so no row retains an older
-- six-product or anchor-only allowlist.
update public.download_tool_scopes
set allowed_pass_types = case
  when tool in (
    'passport-full', 'ai-background-full', 'cv-export',
    'cover-letter-export', 'application-bundle-export'
  ) then array['job-search-pass', 'general-pass']
  when tool in (
    'pdf-ocr-docx', 'advanced-grammar', 'pdf-edit', 'edit_pdf', 'translate_block'
  ) then array['job-search-pass', 'student-pass', 'general-pass']
  when tool in (
    'plagiarism-report', 'ai-essay', 'ai-summary', 'ai-flashcards',
    'ai-practice-test', 'paraphraser', 'flashcard-pdf'
  ) then array['student-pass', 'general-pass']
  when tool in (
    'niche-report', 'seller-pack', 'brand-kit-expanded',
    'seller-keyword-report', 'ai-background-batch'
  ) then array['seller-pro', 'general-pass']
  else '{}'::text[]
end;

-- Owner-facing catalog and platform-control records. There are no browser write
-- policies: all mutations go through the owner-checked RPCs below.
create table if not exists public.admin_platform_controls (
  id boolean primary key default true check (id),
  front_end_payments_enabled boolean not null default true,
  credits_enabled boolean not null default true,
  netlify_monitoring_enabled boolean not null default true,
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now()
);
insert into public.admin_platform_controls (
  id, front_end_payments_enabled, credits_enabled, netlify_monitoring_enabled
) values (true, true, true, true) on conflict (id) do nothing;
alter table public.admin_platform_controls enable row level security;
revoke all on public.admin_platform_controls from public, anon, authenticated;
grant select on public.admin_platform_controls to authenticated;
grant all on public.admin_platform_controls to service_role;
drop policy if exists "admin_platform_controls_admin_read" on public.admin_platform_controls;
create policy "admin_platform_controls_admin_read" on public.admin_platform_controls
for select to authenticated using (public.is_admin());

create table if not exists public.access_tool_catalog (
  tool text primary key,
  label text not null,
  available boolean not null default true
);
insert into public.access_tool_catalog (tool, label, available)
select tool, label, available from public.download_tool_scopes
on conflict (tool) do update set label = excluded.label, available = excluded.available;
alter table public.access_tool_catalog enable row level security;
revoke all on public.access_tool_catalog from public, anon, authenticated;
grant select on public.access_tool_catalog to authenticated;
grant all on public.access_tool_catalog to service_role;
drop policy if exists "access_tool_catalog_admin_read" on public.access_tool_catalog;
create policy "access_tool_catalog_admin_read" on public.access_tool_catalog
for select to authenticated using (public.is_admin());

create table if not exists public.admin_access_grants (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  email text not null,
  unlimited_access boolean not null default false,
  credit_amount integer not null default 0 check (credit_amount >= 0),
  tool_slugs text[] not null default '{}'::text[],
  free_lifetime boolean not null default true,
  expires_at timestamptz,
  status text not null default 'active' check (status in ('active', 'revoked')),
  idempotency_key text not null unique,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    (free_lifetime and expires_at is null)
    or (not free_lifetime and expires_at is not null)
  )
);
create index if not exists admin_access_grants_user_idx
  on public.admin_access_grants(user_id, status, created_at desc);
alter table public.admin_access_grants enable row level security;
revoke all on public.admin_access_grants from public, anon, authenticated;
grant select on public.admin_access_grants to authenticated;
grant all on public.admin_access_grants to service_role;
drop policy if exists "admin_access_grants_owner_read" on public.admin_access_grants;
create policy "admin_access_grants_owner_read" on public.admin_access_grants
for select to authenticated using (public.is_owner());

-- Link owner-created access entitlements to their grant so revoking one grant
-- cannot revoke a different grant for the same user and tool.
alter table public.entitlements
  add column if not exists admin_access_grant_id uuid
  references public.admin_access_grants(id) on delete cascade;
revoke insert, update, delete on public.entitlements from anon, authenticated;
grant select on public.entitlements to authenticated;
grant all on public.entitlements to service_role;

create or replace function public.assert_admin_owner()
returns void language plpgsql security definer set search_path = public, auth
as $$
begin
  if auth.uid() is null or not public.is_owner() or not exists (
    select 1 from auth.users
    where id = auth.uid() and email_confirmed_at is not null
  ) then
    raise exception 'owner role and confirmed email required';
  end if;
end;
$$;
revoke all on function public.assert_admin_owner() from public, anon;
grant execute on function public.assert_admin_owner() to authenticated, service_role;

create or replace function public.set_platform_controls(
  p_front_end_payments_enabled boolean,
  p_credits_enabled boolean,
  p_netlify_monitoring_enabled boolean
)
returns jsonb language plpgsql security definer set search_path = public, auth
as $$
declare
  v_owner uuid := auth.uid();
begin
  perform public.assert_admin_owner();
  if p_front_end_payments_enabled is null or p_credits_enabled is null
    or p_netlify_monitoring_enabled is null then
    raise exception 'all platform control values are required';
  end if;
  insert into public.admin_platform_controls (
    id, front_end_payments_enabled, credits_enabled, netlify_monitoring_enabled,
    updated_by, updated_at
  ) values (
    true, p_front_end_payments_enabled, p_credits_enabled,
    p_netlify_monitoring_enabled, v_owner, now()
  ) on conflict (id) do update set
    front_end_payments_enabled = excluded.front_end_payments_enabled,
    credits_enabled = excluded.credits_enabled,
    netlify_monitoring_enabled = excluded.netlify_monitoring_enabled,
    updated_by = excluded.updated_by, updated_at = now();
  return jsonb_build_object(
    'frontEndPaymentsEnabled', p_front_end_payments_enabled,
    'creditsEnabled', p_credits_enabled,
    'netlifyMonitoringEnabled', p_netlify_monitoring_enabled
  );
end;
$$;
revoke all on function public.set_platform_controls(boolean, boolean, boolean) from public, anon, authenticated;
grant execute on function public.set_platform_controls(boolean, boolean, boolean) to authenticated, service_role;

-- Enable/disable only the six one-time products through the confirmed-owner
-- pipeline. PDF/Image Plus and Seller Pro remain inactive anchors.
create or replace function public.set_live_product_enabled(p_sku text, p_enabled boolean)
returns jsonb language plpgsql security definer set search_path = public, auth
as $$
declare
  v_product public.credit_products%rowtype;
  v_approver uuid := auth.uid();
begin
  perform public.assert_admin_owner();
  if p_enabled is null then raise exception 'enabled value is required'; end if;
  if p_sku not in (
    'credits_single', 'credits_starter', 'credits_creator', 'job_search_pass_30d',
    'student_pass_90d', 'all_access_pass_90d'
  ) then
    raise exception 'product is not in the approved live catalog';
  end if;
  select * into v_product from public.credit_products where sku = p_sku for update;
  if not found or v_product.is_sandbox then raise exception 'live product not found'; end if;
  if p_enabled and (not (
    (p_sku = 'credits_single' and v_product.credit_quantity = 1 and v_product.price = 2.99 and v_product.product_type = 'credits' and v_product.pass_type is null and v_product.interval_days is null)
    or (p_sku = 'credits_starter' and v_product.credit_quantity = 5 and v_product.price = 4.99 and v_product.product_type = 'credits' and v_product.pass_type is null and v_product.interval_days is null)
    or (p_sku = 'credits_creator' and v_product.credit_quantity = 20 and v_product.price = 14.99 and v_product.product_type = 'credits' and v_product.pass_type is null and v_product.interval_days is null)
    or (p_sku = 'job_search_pass_30d' and v_product.credit_quantity = 0 and v_product.price = 7.99 and v_product.product_type = 'entitlement' and v_product.pass_type = 'job-search-pass' and v_product.interval_days = 30)
    or (p_sku = 'student_pass_90d' and v_product.credit_quantity = 0 and v_product.price = 14.99 and v_product.product_type = 'entitlement' and v_product.pass_type = 'student-pass' and v_product.interval_days = 90)
    or (p_sku = 'all_access_pass_90d' and v_product.credit_quantity = 0 and v_product.price = 24.99 and v_product.product_type = 'entitlement' and v_product.pass_type = 'general-pass' and v_product.interval_days = 90)
  ) or v_product.currency <> 'USD' or v_product.price <= 0) then
    raise exception 'live product terms do not match the approved catalog';
  end if;
  if p_enabled then
    update public.credit_products
    set active = true, catalog_status = 'approved', approved_at = now(),
        approved_by = v_approver, provider_price_id = null, updated_at = now()
    where sku = p_sku;
  else
    update public.credit_products
    set active = false, catalog_status = 'draft', approved_at = null,
        approved_by = null, provider_price_id = null, updated_at = now()
    where sku = p_sku;
  end if;
  return jsonb_build_object('sku', p_sku, 'enabled', p_enabled);
end;
$$;
revoke all on function public.set_live_product_enabled(text, boolean) from public, anon, authenticated;
grant execute on function public.set_live_product_enabled(text, boolean) to authenticated, service_role;

create or replace function public.set_credit_catalog_enabled(p_enabled boolean)
returns integer language plpgsql security definer set search_path = public, auth
as $$
begin
  perform public.assert_admin_owner();
  perform public.set_live_product_enabled('credits_single', p_enabled);
  perform public.set_live_product_enabled('credits_starter', p_enabled);
  perform public.set_live_product_enabled('credits_creator', p_enabled);
  return 3;
end;
$$;
revoke all on function public.set_credit_catalog_enabled(boolean) from public, anon, authenticated;
grant execute on function public.set_credit_catalog_enabled(boolean) to authenticated, service_role;

create or replace function public.set_live_payments_enabled(p_enabled boolean)
returns integer language plpgsql security definer set search_path = public, auth
as $$
begin
  perform public.assert_admin_owner();
  perform public.set_live_product_enabled('credits_single', p_enabled);
  perform public.set_live_product_enabled('credits_starter', p_enabled);
  perform public.set_live_product_enabled('credits_creator', p_enabled);
  perform public.set_live_product_enabled('job_search_pass_30d', p_enabled);
  perform public.set_live_product_enabled('student_pass_90d', p_enabled);
  perform public.set_live_product_enabled('all_access_pass_90d', p_enabled);
  return 6;
end;
$$;
revoke all on function public.set_live_payments_enabled(boolean) from public, anon, authenticated;
grant execute on function public.set_live_payments_enabled(boolean) to authenticated, service_role;

-- Grant credits and/or tool access by the registered email address. Credit
-- amounts are ordinary non-expiring credits. Access entitlements use reserved
-- email-access pass names; the reservation functions recognize only those names
-- in addition to the explicit Job-Search Pass and future Seller Pro allowlists.
create or replace function public.grant_user_access(
  p_email text,
  p_idempotency_key text,
  p_unlimited_access boolean default false,
  p_credit_amount integer default 0,
  p_tool_slugs text[] default '{}'::text[],
  p_free_lifetime boolean default true,
  p_expires_at timestamptz default null
) returns uuid language plpgsql security definer set search_path = public, auth
as $$
declare
  v_user_id uuid;
  v_grant_id uuid;
  v_existing public.admin_access_grants%rowtype;
  v_email text;
  v_tools text[];
  v_email_count integer;
begin
  perform public.assert_admin_owner();
  if p_idempotency_key is null or p_idempotency_key !~ '^[A-Za-z0-9:_-]{8,200}$' then
    raise exception 'a valid idempotency key is required';
  end if;
  v_email := lower(btrim(coalesce(p_email, '')));
  if v_email !~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'enter a valid registered email address';
  end if;
  p_credit_amount := coalesce(p_credit_amount, 0);
  if p_credit_amount < 0 or p_credit_amount > 1000000 then
    raise exception 'credit amount must be between 0 and 1000000';
  end if;
  select coalesce(array_agg(selected.tool order by selected.tool), '{}'::text[])
  into v_tools
  from (select distinct btrim(tool) as tool from unnest(coalesce(p_tool_slugs, '{}'::text[])) as input(tool)) as selected;
  if coalesce(p_unlimited_access, false) then
    v_tools := '{}'::text[];
  end if;
  if exists (
    select 1 from unnest(v_tools) as item(tool)
    where item.tool = '' or not exists (
      select 1 from public.access_tool_catalog
      where tool = item.tool and available
    )
  ) then
    raise exception 'one or more selected tools are not available for grants';
  end if;
  if not coalesce(p_unlimited_access, false) and p_credit_amount = 0
    and coalesce(array_length(v_tools, 1), 0) = 0 then
    raise exception 'choose unlimited access, a credit amount, or at least one tool';
  end if;
  if coalesce(p_free_lifetime, true) then
    p_expires_at := null;
  elsif p_expires_at is null or p_expires_at <= now() then
    raise exception 'choose a lifetime grant or a future expiry date';
  end if;

  perform pg_advisory_xact_lock(hashtext('applykit:admin-access-grant'), hashtext(p_idempotency_key));
  select * into v_existing from public.admin_access_grants where idempotency_key = p_idempotency_key;
  if found then
    if v_existing.email is distinct from v_email
      or v_existing.created_by is distinct from auth.uid()
      or v_existing.unlimited_access is distinct from coalesce(p_unlimited_access, false)
      or v_existing.credit_amount is distinct from p_credit_amount
      or v_existing.tool_slugs is distinct from v_tools
      or v_existing.free_lifetime is distinct from coalesce(p_free_lifetime, true)
      or v_existing.expires_at is distinct from p_expires_at then
      raise exception 'access grant idempotency key belongs to a different operation';
    end if;
    return v_existing.id;
  end if;

  select count(*) into v_email_count from auth.users where lower(email) = v_email;
  if v_email_count = 0 then
    raise exception 'No registered user with that email. Ask them to sign up first.';
  end if;
  if v_email_count <> 1 then
    raise exception 'multiple registered users have that email; contact support';
  end if;
  select id into v_user_id from auth.users where lower(email) = v_email;

  insert into public.admin_access_grants (
    user_id, email, unlimited_access, credit_amount, tool_slugs, free_lifetime,
    expires_at, idempotency_key, created_by
  ) values (
    v_user_id, v_email, coalesce(p_unlimited_access, false), p_credit_amount,
    v_tools, coalesce(p_free_lifetime, true), p_expires_at, p_idempotency_key, auth.uid()
  ) returning id into v_grant_id;

  if coalesce(p_unlimited_access, false) then
    insert into public.entitlements (
      user_id, product_pass_type, starts_at, ends_at, status, admin_access_grant_id
    ) values (
      v_user_id, 'email-access-unlimited', now(), p_expires_at, 'active', v_grant_id
    );
  elsif coalesce(array_length(v_tools, 1), 0) > 0 then
    insert into public.entitlements (
      user_id, product_pass_type, starts_at, ends_at, status, admin_access_grant_id
    )
    select v_user_id, 'email-access:' || selected.tool, now(), p_expires_at, 'active', v_grant_id
    from unnest(v_tools) as selected(tool);
  end if;

  if p_credit_amount > 0 then
    perform public.apply_credit_entry(
      v_user_id, p_credit_amount, 'admin_grant', 'access_grant', v_grant_id::text,
      'admin_access_grant:' || v_grant_id::text
    );
  end if;
  return v_grant_id;
end;
$$;
revoke all on function public.grant_user_access(text, text, boolean, integer, text[], boolean, timestamptz) from public, anon, authenticated;
grant execute on function public.grant_user_access(text, text, boolean, integer, text[], boolean, timestamptz) to authenticated, service_role;

create or replace function public.set_user_access_grant_active(p_grant_id uuid, p_active boolean)
returns boolean language plpgsql security definer set search_path = public, auth
as $$
begin
  perform public.assert_admin_owner();
  if p_grant_id is null or p_active is null then raise exception 'grant and active value are required'; end if;
  if p_active and exists (
    select 1 from public.admin_access_grants
    where id = p_grant_id and not free_lifetime and expires_at <= now()
  ) then
    raise exception 'an expired access grant cannot be reactivated; create a new grant';
  end if;
  update public.admin_access_grants
  set status = case when p_active then 'active' else 'revoked' end, updated_at = now()
  where id = p_grant_id;
  if not found then raise exception 'access grant not found'; end if;
  update public.entitlements
  set status = case when p_active then 'active' else 'revoked' end
  where admin_access_grant_id = p_grant_id;
  return true;
end;
$$;
revoke all on function public.set_user_access_grant_active(uuid, boolean) from public, anon, authenticated;
grant execute on function public.set_user_access_grant_active(uuid, boolean) to authenticated, service_role;

-- The existing reservation functions are copied below with only the entitlement
-- predicate expanded to recognize owner-created email-access entitlements.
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
  if p_tool in ('plagiarism-report', 'ai-essay', 'advanced-grammar', 'ai-summary', 'ai-flashcards', 'ai-practice-test', 'paraphraser', 'translate-pdf') then
    if not exists (select 1 from pg_tables where schemaname = 'public' and tablename = 'provider_unit_controls') then
      raise exception 'provider controls are not configured';
    end if;
    perform public.assert_provider_unit_active(p_tool);
  end if;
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
      raise exception 'invalid page or word block count';
    end if;
  elsif p_page_count is not null then
    raise exception 'page or word count is only valid for block-priced exports';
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
      and (
      product_pass_type = any(coalesce(v_scope.allowed_pass_types, '{}'::text[]))
      or product_pass_type in ('email-access-unlimited', 'email-access:' || p_tool)
    )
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
      'passType', v_pass_type, 'unitCount', p_unit_count,
      'pageCount', case when v_scope.input_kind = 'pages' then p_page_count else null end,
      'wordCount', case when v_scope.input_kind = 'words' then p_page_count else null end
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
      'creditCost', v_download.credit_cost, 'unitCount', v_download.unit_count,
      'pageCount', case when v_download.input_kind = 'pages' then v_download.page_count else null end,
      'wordCount', case when v_download.input_kind = 'words' then v_download.page_count else null end,
      'passType', v_download.pass_type
    );
  end if;

  -- An active in-scope pass always takes priority over ordinary credits. There
  -- is no first-free branch: CV and cover letter each need their own reservation.
  select * into v_entitlement from public.entitlements
  where user_id = p_user_id and status = 'active'
    and (
      product_pass_type = any(coalesce(v_scope.allowed_pass_types, '{}'::text[]))
      or product_pass_type in ('email-access-unlimited', 'email-access:' || p_tool)
    )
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
    idempotency_key, unit_count, page_count, credit_cost, pass_type, input_kind
  ) values (
    v_download_id, p_user_id, p_spec_slug, p_tool, 'full', 'reserved', v_authorization,
    p_idempotency_key, p_unit_count, p_page_count, v_credit_cost, v_pass_type, v_scope.input_kind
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
    'creditCost', v_credit_cost, 'unitCount', p_unit_count,
    'pageCount', case when v_scope.input_kind = 'pages' then p_page_count else null end,
    'wordCount', case when v_scope.input_kind = 'words' then p_page_count else null end,
    'passType', v_pass_type
  );
end;
$$;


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
      'passType', case
        when v_due = 0 and v_cv_quote->>'passType' = 'job-search-pass'
          and v_cover_quote->>'passType' = 'job-search-pass' then 'job-search-pass'
        when v_due = 0 then 'email-access'
        else null
      end,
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
      'passType', case
        when v_due = 0 and v_cv_row.pass_type = 'job-search-pass'
          and v_cover_row.pass_type = 'job-search-pass' then 'job-search-pass'
        when v_due = 0 then 'email-access'
        else null
      end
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
    'passType', case
      when v_due = 0 and v_cv_quote->>'passType' = 'job-search-pass'
        and v_cover_quote->>'passType' = 'job-search-pass' then 'job-search-pass'
      when v_due = 0 then 'email-access'
      else null
    end
  );
end;
$$;


revoke all on function public.reserve_download_v3(uuid, text, text, text, integer, integer, boolean) from public, anon, authenticated;
grant execute on function public.reserve_download_v3(uuid, text, text, text, integer, integer, boolean) to service_role;
revoke all on function public.reserve_application_bundle_v2(uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.reserve_application_bundle_v2(uuid, text, boolean) to service_role;

-- Keep the public v2 entry points explicitly on the final scoped implementation.
-- In particular, Niche's atomic unlock calls reserve_download_v2 directly; it
-- must not retain an older entitlement predicate or bypass email-access grants.
create or replace function public.reserve_download_v2(
  p_user_id uuid,
  p_tool text,
  p_spec_slug text default null,
  p_idempotency_key text default null,
  p_unit_count integer default 1,
  p_page_count integer default null
)
returns jsonb language plpgsql security definer set search_path = public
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
returns jsonb language plpgsql security definer set search_path = public
as $$
begin
  return public.reserve_download_v3(
    p_user_id, p_tool, p_spec_slug, null, p_unit_count, p_page_count, true
  );
end;
$$;
revoke all on function public.quote_download_v2(uuid, text, text, integer, integer) from public, anon, authenticated;
grant execute on function public.quote_download_v2(uuid, text, text, integer, integer) to service_role;

-- Read-only Niche quote. This validates the same curated report and custom
-- fallback authorization as unlock_niche_launch_reports, then calls the scoped
-- quote path. It never inserts a report, receipt, download, or credit entry.
create or replace function public.quote_niche_launch_reports(
  p_user_id uuid,
  p_report_key text,
  p_input jsonb,
  p_report jsonb,
  p_custom_request_id uuid default null
)
returns jsonb language plpgsql security definer set search_path = public
as $$
declare
  v_report public.niche_launch_reports%rowtype;
  v_quote jsonb;
  v_balance integer;
begin
  if p_user_id is null then raise exception 'user is required'; end if;
  if p_report_key is null or p_report_key !~ '^[a-f0-9]{32,64}$' then
    raise exception 'a valid report key is required';
  end if;
  if p_input is null or jsonb_typeof(p_input) <> 'object' then
    raise exception 'valid niche constraints are required';
  end if;
  if p_report is null or jsonb_typeof(p_report) <> 'object'
    or jsonb_array_length(coalesce(p_report->'niches', '[]'::jsonb)) <> 3
    or p_report->>'reportKey' is distinct from p_report_key
    or coalesce(p_report->>'fallback', 'false') not in ('true', 'false') then
    raise exception 'report payload does not match the report key';
  end if;

  select * into v_report from public.niche_launch_reports
    where user_id = p_user_id and report_key = p_report_key;
  if found then
    select coalesce((select current_balance from public.credit_balances where user_id = p_user_id), 0)
    into v_balance;
    return jsonb_build_object(
      'quote', true, 'tool', 'niche-report', 'label', 'Niche Finder Launch Report set',
      'report', v_report.report, 'reportKey', p_report_key, 'alreadyUnlocked', true, 'cached', true,
      'authorizationType', v_report.authorization_type, 'creditCost', 0,
      'chargeCreditCost', 0, 'balance', v_balance, 'balanceAfter', v_balance,
      'sufficient', true, 'unitCount', 1
    );
  end if;

  if coalesce(p_report->>'fallback', 'false') = 'false'
    and (p_report->>'customRequest' is not null or p_custom_request_id is not null) then
    raise exception 'custom niche request authorization is required for a fallback';
  end if;
  if coalesce(p_report->>'fallback', 'false') = 'true' then
    if p_custom_request_id is null
      or p_report->>'customRequest' is null
      or btrim(p_report->>'customRequest') = ''
      or not exists (
        select 1 from public.niche_custom_requests
        where id = p_custom_request_id and user_id = p_user_id
          and report_key = p_report_key and request = p_report->>'customRequest'
      ) then
      raise exception 'custom niche request authorization is missing';
    end if;
  end if;

  v_quote := public.reserve_download_v3(
    p_user_id, 'niche-report', null, null, 1, null, true
  );
  return v_quote || jsonb_build_object(
    'tool', 'niche-report', 'label', 'Niche Finder Launch Report set',
    'reportKey', p_report_key, 'alreadyUnlocked', false
  );
end;
$$;
revoke all on function public.quote_niche_launch_reports(uuid, text, jsonb, jsonb, uuid) from public, anon, authenticated;
grant execute on function public.quote_niche_launch_reports(uuid, text, jsonb, jsonb, uuid) to service_role;

-- Revoking a tool grant does not reverse previously issued one-time credits;
-- ordinary credits never expire. New reservations re-check entitlement status
-- and expiry. Existing capture, webhook, refund, and reservation-reversal paths
-- are intentionally unchanged.
