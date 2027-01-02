-- ApplyKit Translate & Text v3 / pass-cap policy.
-- Apply to ApplyKit only after 000012/000013 and a plan-appropriate data backup.
-- Provider outputs remain fail-closed until measured cost/layout approval.

alter table public.downloads add column if not exists character_count integer;
alter table public.downloads add column if not exists cap_fallback boolean not null default false;
alter table public.downloads add column if not exists cap_period_start timestamptz;
alter table public.downloads add column if not exists cap_blocks integer;
alter table public.downloads add column if not exists cap_key text;
alter table public.downloads add column if not exists input_kind text not null default 'pages';
alter table public.download_tool_scopes add column if not exists input_kind text not null default 'pages';
alter table public.credit_ledger add column if not exists reason text;

do $$
begin
  alter table public.downloads drop constraint if exists downloads_input_kind_check;
  alter table public.downloads add constraint downloads_input_kind_check
    check (input_kind in ('pages', 'words', 'characters'));
  alter table public.download_tool_scopes drop constraint if exists download_tool_scopes_input_kind_check;
  alter table public.download_tool_scopes add constraint download_tool_scopes_input_kind_check
    check (input_kind in ('pages', 'words', 'characters'));
end;
$$;

-- Canonical units use the existing per_page_block storage constraint, with an
-- explicit input_kind so characters can never be mistaken for PDF pages.
insert into public.download_tool_scopes (
  tool, label, pricing_mode, credit_cost, page_block_size, max_unit_count,
  max_page_count, allowed_pass_types, requires_spec, available, input_kind
) values
  ('translate_block', 'Translate & Text — 10,000 Unicode characters', 'per_page_block', 1, 10000, 1, 100000,
   array['job-search-pass', 'student-pass', 'general-pass'], false, true, 'characters'),
  ('edit_pdf', 'Edit PDF / Find & Replace PDF', 'per_page_block', 1, 50, 1, 50,
   array['job-search-pass', 'student-pass', 'general-pass'], false, true, 'pages')
on conflict (tool) do update set
  label = excluded.label, pricing_mode = excluded.pricing_mode,
  credit_cost = excluded.credit_cost, page_block_size = excluded.page_block_size,
  max_unit_count = excluded.max_unit_count, max_page_count = excluded.max_page_count,
  allowed_pass_types = excluded.allowed_pass_types, requires_spec = false,
  available = excluded.available, input_kind = excluded.input_kind;

-- Owner-created tool grants use this catalog as their availability check.
insert into public.access_tool_catalog (tool, label, available)
select tool, label, available from public.download_tool_scopes
where tool in ('edit_pdf', 'translate_block')
on conflict (tool) do update set label = excluded.label, available = excluded.available;

-- The standalone page-based Translate PDF is retired for new reservations.
update public.download_tool_scopes set available = false where tool = 'translate-pdf';
update public.access_tool_catalog set available = false where tool = 'translate-pdf';

create table if not exists public.pass_cap_config (
  pass_type text not null,
  tool text not null,
  cap_blocks integer not null check (cap_blocks > 0),
  interval_days integer not null check (interval_days > 0),
  primary key (pass_type, tool)
);
insert into public.pass_cap_config (pass_type, tool, cap_blocks, interval_days) values
  ('job-search-pass', 'translate_block', 6, 30),
  ('student-pass', 'translate_block', 10, 90),
  ('general-pass', 'translate_block', 20, 90)
on conflict (pass_type, tool) do update set
  cap_blocks = excluded.cap_blocks, interval_days = excluded.interval_days;
alter table public.pass_cap_config enable row level security;
revoke all on public.pass_cap_config from public, anon, authenticated;
grant select on public.pass_cap_config to authenticated;
grant all on public.pass_cap_config to service_role;

-- One counter per exact pass grant period. The period starts at the
-- entitlement's starts_at timestamp; a repurchase creates a new grant and
-- therefore a new counter, even when two grants start on the same calendar day.
create table if not exists public.pass_cap_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  pass_type text not null,
  tool text not null,
  period_start timestamptz not null,
  used_blocks integer not null default 0 check (used_blocks >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, pass_type, tool, period_start)
);
create index if not exists pass_cap_usage_user_idx on public.pass_cap_usage(user_id, pass_type, tool);
alter table public.pass_cap_usage enable row level security;
revoke all on public.pass_cap_usage from public, anon, authenticated;
grant all on public.pass_cap_usage to service_role;

create table if not exists public.translate_free_usage (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  ip_hash text,
  characters integer not null check (characters > 0),
  kind text not null default 'free' check (kind in ('free', 'preview')),
  created_at timestamptz not null default now(),
  check ((user_id is not null) or (ip_hash is not null and ip_hash ~ '^[a-f0-9]{64}$'))
);
create index if not exists translate_free_usage_user_idx on public.translate_free_usage(user_id, created_at desc);
create index if not exists translate_free_usage_ip_idx on public.translate_free_usage(ip_hash, created_at desc);
alter table public.translate_free_usage enable row level security;
revoke all on public.translate_free_usage from public, anon, authenticated;
grant all on public.translate_free_usage to service_role;

create table if not exists public.translate_glossaries (
  user_id uuid primary key references auth.users(id) on delete cascade,
  terms jsonb not null default '[]'::jsonb,
  do_not_translate jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.translate_glossaries enable row level security;
revoke all on public.translate_glossaries from public, anon, authenticated;
grant select on public.translate_glossaries to authenticated;
grant all on public.translate_glossaries to service_role;
drop policy if exists translate_glossaries_own_read on public.translate_glossaries;
create policy translate_glossaries_own_read on public.translate_glossaries
for select to authenticated using (auth.uid() = user_id);

-- Provider controls are created here as well as in the local legacy migration
-- so this file can be rehearsed independently. No row is active initially.
create table if not exists public.provider_unit_controls (
  unit text primary key,
  status text not null default 'locked' check (status in ('locked', 'active', 'inactive')),
  spike_status text not null default 'pending' check (spike_status in ('pending', 'passed', 'failed')),
  measured_cost_usd numeric,
  credit_cost integer,
  evidence jsonb not null default '{}'::jsonb,
  monthly_budget_usd numeric not null default 0 check (monthly_budget_usd >= 0),
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now(),
  check (measured_cost_usd is null or measured_cost_usd >= 0),
  check (credit_cost is null or credit_cost > 0)
);
insert into public.provider_unit_controls (unit) values ('translate_block') on conflict (unit) do nothing;
alter table public.provider_unit_controls enable row level security;
revoke all on public.provider_unit_controls from public, anon, authenticated;
grant select on public.provider_unit_controls to authenticated;
grant all on public.provider_unit_controls to service_role;

create table if not exists public.translate_block_jobs (
  id uuid primary key default gen_random_uuid(),
  download_id uuid not null unique references public.downloads(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  content_hash text not null check (content_hash ~ '^[a-f0-9]{64}$'),
  character_count integer not null check (character_count > 0),
  status text not null default 'reserved' check (status in ('reserved', 'completed')),
  translated_text text,
  estimated_cost_usd numeric not null default 0 check (estimated_cost_usd >= 0),
  actual_cost_usd numeric check (actual_cost_usd is null or actual_cost_usd >= 0),
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
alter table public.translate_block_jobs enable row level security;
revoke all on public.translate_block_jobs from public, anon, authenticated;
grant all on public.translate_block_jobs to service_role;

create or replace function public.assert_translate_block_active(p_unit text default 'translate_block')
returns void language plpgsql security definer set search_path = public, auth
as $$
declare
  v_control public.provider_unit_controls%rowtype;
  v_scope public.download_tool_scopes%rowtype;
  v_expected integer;
begin
  if p_unit is distinct from 'translate_block' then raise exception 'unknown Translate unit'; end if;
  select * into v_control from public.provider_unit_controls where unit = 'translate_block';
  select * into v_scope from public.download_tool_scopes where tool = 'translate_block';
  if v_control.unit is null or v_scope.tool is null or v_control.status <> 'active'
    or v_control.spike_status <> 'passed' or v_control.measured_cost_usd is null
    or v_control.monthly_budget_usd <= 0 or not v_scope.available
    or coalesce(v_control.evidence->>'cost_spike_passed', 'false') <> 'true'
    or coalesce(v_control.evidence->>'layout_sample_reviewed', 'false') <> 'true' then
    raise exception 'Translate is locked or inactive';
  end if;
  v_expected := case when v_control.measured_cost_usd <= 0.35 then 1 else 2 end;
  if v_control.credit_cost is distinct from v_expected or v_scope.credit_cost is distinct from v_expected then
    raise exception 'Translate credit tariff does not match measured-cost margin';
  end if;
end;
$$;
revoke all on function public.assert_translate_block_active(text) from public, anon, authenticated;
grant execute on function public.assert_translate_block_active(text) to service_role;

create or replace function public.set_translate_block_provider_control(
  p_status text,
  p_spike_status text,
  p_measured_cost_usd numeric,
  p_credit_cost integer,
  p_evidence jsonb,
  p_monthly_budget_usd numeric
) returns jsonb language plpgsql security definer set search_path = public, auth
as $$
declare
  v_expected integer;
  v_evidence jsonb := coalesce(p_evidence, '{}'::jsonb);
begin
  perform public.assert_admin_owner();
  if p_status not in ('locked', 'active', 'inactive') or p_spike_status not in ('pending', 'passed', 'failed') then
    raise exception 'invalid Translate provider control state';
  end if;
  if p_measured_cost_usd is not null and (p_measured_cost_usd < 0 or p_measured_cost_usd > 0.75) then
    raise exception 'measured Translate cost must be between 0 and 0.75 USD';
  end if;
  if p_monthly_budget_usd is null or p_monthly_budget_usd < 0 then raise exception 'a non-negative budget is required'; end if;
  if p_status = 'active' then
    if p_spike_status <> 'passed' or p_measured_cost_usd is null or p_monthly_budget_usd <= 0
      or coalesce(v_evidence->>'cost_spike_passed', 'false') <> 'true'
      or coalesce(v_evidence->>'layout_sample_reviewed', 'false') <> 'true' then
      raise exception 'active Translate requires passed cost/layout spikes, measured cost, evidence, and positive budget';
    end if;
    v_expected := case when p_measured_cost_usd <= 0.35 then 1 else 2 end;
    if p_credit_cost is distinct from v_expected then raise exception 'Translate credit tariff does not match measured-cost margin'; end if;
  else
    v_expected := null;
  end if;
  update public.provider_unit_controls set
    status = p_status, spike_status = p_spike_status, measured_cost_usd = p_measured_cost_usd,
    credit_cost = v_expected, evidence = v_evidence, monthly_budget_usd = p_monthly_budget_usd,
    updated_by = auth.uid(), updated_at = now()
  where unit = 'translate_block';
  update public.download_tool_scopes set available = (p_status = 'active'),
    credit_cost = coalesce(v_expected, 1) where tool = 'translate_block';
  update public.access_tool_catalog set available = (p_status = 'active') where tool = 'translate_block';
  return jsonb_build_object('unit', 'translate_block', 'status', p_status, 'creditCost', v_expected);
end;
$$;
revoke all on function public.set_translate_block_provider_control(text, text, numeric, integer, jsonb, numeric) from public, anon, authenticated;
grant execute on function public.set_translate_block_provider_control(text, text, numeric, integer, jsonb, numeric) to authenticated, service_role;

-- Select in the required order: owner/compliance access is handled by the
-- reservation function; General, then Job/Student, then credits.
create or replace function public.select_translate_pass(
  p_user_id uuid,
  p_blocks integer
) returns jsonb language plpgsql security definer set search_path = public, auth
as $$
declare
  v_entitlement public.entitlements%rowtype;
  v_cap public.pass_cap_config%rowtype;
  v_usage public.pass_cap_usage%rowtype;
  v_pass_type text;
  v_period timestamptz;
  v_used integer;
  v_exhausted boolean := false;
begin
  for v_entitlement in
    select * from public.entitlements
    where user_id = p_user_id and status = 'active' and starts_at <= now() and (ends_at is null or ends_at > now())
      and product_pass_type in ('general-pass', 'all-access-pass', 'all_access_pass_90d', 'job-search-pass', 'job_search_pass_30d', 'student-pass', 'student_pass_90d')
    order by case
      when product_pass_type in ('general-pass', 'all-access-pass', 'all_access_pass_90d') then 0
      when product_pass_type in ('job-search-pass', 'job_search_pass_30d') then 1
      when product_pass_type in ('student-pass', 'student_pass_90d') then 2
      else 3
    end, ends_at desc nulls last
    for update
  loop
    v_pass_type := case
      when v_entitlement.product_pass_type in ('general-pass', 'all-access-pass', 'all_access_pass_90d') then 'general-pass'
      when v_entitlement.product_pass_type in ('job-search-pass', 'job_search_pass_30d') then 'job-search-pass'
      else 'student-pass' end;
    select * into v_cap from public.pass_cap_config
    where pass_type = v_pass_type and tool = 'translate_block';
    if not found then continue; end if;
    v_period := v_entitlement.starts_at;
    perform pg_advisory_xact_lock(
      hashtext('applykit:translate-pass-cap'),
      hashtext(p_user_id::text || ':' || v_pass_type || ':' || v_period::text)
    );
    select * into v_usage from public.pass_cap_usage
    where user_id = p_user_id and pass_type = v_pass_type and tool = 'translate_block' and period_start = v_period
    for update;
    v_used := coalesce(v_usage.used_blocks, 0);
    if v_used + p_blocks <= v_cap.cap_blocks then
      return jsonb_build_object(
        'selected', true, 'entitlementId', v_entitlement.id, 'passType', v_pass_type,
        'capBlocks', v_cap.cap_blocks, 'usedBlocks', v_used,
        'remainingBlocks', v_cap.cap_blocks - v_used - p_blocks,
        'periodStart', v_period, 'capExhausted', v_exhausted
      );
    end if;
    v_exhausted := true;
  end loop;
  return jsonb_build_object('selected', false, 'capExhausted', v_exhausted);
end;
$$;
revoke all on function public.select_translate_pass(uuid, integer) from public, anon, authenticated;
grant execute on function public.select_translate_pass(uuid, integer) to service_role;

create or replace function public.apply_credit_entry_with_reason(
  p_user_id uuid,
  p_delta integer,
  p_entry_type text,
  p_reference_type text,
  p_reference_id text,
  p_idempotency_key text,
  p_reason text
) returns integer language plpgsql security definer set search_path = public
as $$
declare
  v_balance integer;
  v_existing integer;
begin
  if p_delta = 0 or p_reason is null or btrim(p_reason) = '' then raise exception 'invalid credit entry'; end if;
  if p_idempotency_key is not null then
    select resulting_balance into v_existing from public.credit_ledger where idempotency_key = p_idempotency_key;
    if found then return v_existing; end if;
  end if;
  insert into public.credit_balances(user_id) values (p_user_id) on conflict (user_id) do nothing;
  select current_balance into v_balance from public.credit_balances where user_id = p_user_id for update;
  if v_balance + p_delta < 0 then raise exception 'insufficient credit balance'; end if;
  insert into public.credit_ledger(user_id, delta, resulting_balance, entry_type, reference_type, reference_id, idempotency_key, reason)
  values (p_user_id, p_delta, v_balance + p_delta, p_entry_type, p_reference_type, p_reference_id, p_idempotency_key, p_reason);
  update public.credit_balances set current_balance = v_balance + p_delta, updated_at = now() where user_id = p_user_id;
  return v_balance + p_delta;
end;
$$;
revoke all on function public.apply_credit_entry_with_reason(uuid, integer, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.apply_credit_entry_with_reason(uuid, integer, text, text, text, text, text) to service_role;

create or replace function public.reserve_translate_block_v3(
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
  v_entitlement public.entitlements%rowtype;
  v_selection jsonb;
  v_download_id uuid;
  v_credit_entry_id uuid;
  v_balance integer;
  v_blocks integer;
  v_credit_cost integer;
  v_authorization text;
  v_pass_type text;
  v_cap_fallback boolean := false;
  v_reason text := 'download';
  v_compliance boolean := false;
begin
  if p_user_id is null then raise exception 'user is required'; end if;
  if p_character_count is null or p_character_count < 1 or p_character_count > 100000 then
    raise exception 'invalid Unicode character count';
  end if;
  perform public.assert_translate_block_active('translate_block');
  select * into v_scope from public.download_tool_scopes where tool = 'translate_block';
  select * into v_control from public.provider_unit_controls where unit = 'translate_block';
  v_blocks := ceil(p_character_count::numeric / 10000);
  v_credit_cost := v_control.credit_cost * v_blocks;
  if v_credit_cost < 1 then raise exception 'invalid Translate credit cost'; end if;

  if not coalesce(p_quote, false) then
    if p_idempotency_key is null or p_idempotency_key !~ '^[A-Za-z0-9:_-]{8,200}$' then
      raise exception 'a valid idempotency key is required';
    end if;
    perform pg_advisory_xact_lock(hashtext('applykit:download-v2'), hashtext(p_idempotency_key));
    select * into v_download from public.downloads where idempotency_key = p_idempotency_key;
    if found then
      if v_download.user_id is distinct from p_user_id then raise exception 'download idempotency key belongs to another user'; end if;
      if v_download.tool is distinct from 'translate_block' or v_download.character_count is distinct from p_character_count then
        raise exception 'download idempotency key belongs to a different source';
      end if;
      select coalesce((select current_balance from public.credit_balances where user_id = p_user_id), 0) into v_balance;
      return jsonb_build_object(
        'downloadId', v_download.id, 'status', v_download.status,
        'authorizationType', v_download.authorization_type, 'balance', v_balance,
        'balanceAfter', v_balance, 'sufficient', true, 'creditCost', v_download.credit_cost,
        'chargeCreditCost', case when v_download.authorization_type = 'credit' then v_download.credit_cost else 0 end,
        'characterCount', v_download.character_count, 'blocks', ceil(v_download.character_count::numeric / 10000),
        'passType', v_download.pass_type, 'capFallback', coalesce(v_download.cap_fallback, false)
      );
    end if;
  end if;

  -- Owner-created compliance/access grants take precedence over all passes.
  select * into v_entitlement from public.entitlements
  where user_id = p_user_id and status = 'active' and starts_at <= now()
    and product_pass_type in ('email-access-unlimited', 'email-access:translate_block')
    and (ends_at is null or ends_at > now())
  order by ends_at desc nulls last limit 1 for update;
  v_compliance := v_entitlement.id is not null;
  v_selection := case when v_compliance then '{}'::jsonb else public.select_translate_pass(p_user_id, v_blocks) end;

  select coalesce((select current_balance from public.credit_balances where user_id = p_user_id), 0) into v_balance;
  if coalesce(p_quote, false) then
    if v_compliance then
      v_authorization := 'free'; v_pass_type := v_entitlement.product_pass_type;
    elsif coalesce(v_selection->>'selected', 'false') = 'true' then
      v_authorization := 'entitlement'; v_pass_type := v_selection->>'passType';
    else
      v_authorization := 'credit'; v_cap_fallback := coalesce((v_selection->>'capExhausted')::boolean, false);
      v_reason := case when v_cap_fallback then 'pass_cap_fallback' else 'download' end;
    end if;
    return jsonb_build_object(
      'quote', true, 'tool', 'translate_block', 'label', v_scope.label,
      'authorizationType', v_authorization, 'creditCost', v_credit_cost,
      'chargeCreditCost', case when v_authorization = 'credit' then v_credit_cost else 0 end,
      'balance', v_balance, 'balanceAfter', case when v_authorization = 'credit' and v_balance >= v_credit_cost then v_balance - v_credit_cost else v_balance end,
      'sufficient', v_authorization <> 'credit' or v_balance >= v_credit_cost,
      'entitlementId', case when v_authorization = 'entitlement' then v_selection->>'entitlementId' else v_entitlement.id::text end,
      'passType', v_pass_type, 'unitCount', 1, 'characterCount', p_character_count, 'blocks', v_blocks,
      'capFallback', v_cap_fallback, 'ledgerReason', v_reason
    );
  end if;

  v_download_id := gen_random_uuid();
  if v_compliance then
    v_authorization := 'free'; v_pass_type := v_entitlement.product_pass_type; v_credit_cost := 0;
  elsif coalesce(v_selection->>'selected', 'false') = 'true' then
    v_authorization := 'entitlement'; v_pass_type := v_selection->>'passType';
  else
    v_authorization := 'credit';
    v_cap_fallback := coalesce((v_selection->>'capExhausted')::boolean, false);
    v_reason := case when v_cap_fallback then 'pass_cap_fallback' else 'download' end;
  end if;

  insert into public.downloads (
    id, user_id, tool, preview_or_full, status, authorization_type, idempotency_key,
    unit_count, page_count, character_count, input_kind, credit_cost, pass_type, cap_fallback, cap_key,
    cap_period_start, cap_blocks
  ) values (
    v_download_id, p_user_id, 'translate_block', 'full', 'reserved', v_authorization,
    p_idempotency_key, 1, null, p_character_count, 'characters', v_credit_cost, v_pass_type, v_cap_fallback,
    case when v_authorization = 'entitlement' then nullif(v_selection->>'capKey', '') else null end,
    case when v_authorization = 'entitlement' then (v_selection->>'periodStart')::timestamptz else null end,
    case when v_authorization = 'entitlement' then v_blocks else null end
  );

  if v_authorization = 'entitlement' then
    -- The counter increment and download insert are one transaction. Any error
    -- rolls back both, including the credit fallback path's ledger entry.
    insert into public.pass_cap_usage (user_id, pass_type, tool, period_start, used_blocks, updated_at)
    values (
      p_user_id, v_pass_type, 'translate_block', (v_selection->>'periodStart')::timestamptz,
      coalesce((v_selection->>'usedBlocks')::integer, 0) + v_blocks, now()
    )
    on conflict (user_id, pass_type, tool, period_start) do update set
      used_blocks = public.pass_cap_usage.used_blocks + v_blocks, updated_at = now();
  elsif v_authorization = 'credit' then
    if v_cap_fallback then
      v_balance := public.apply_credit_entry_with_reason(
        p_user_id, -v_credit_cost, 'download', 'download', v_download_id::text,
        'download_reserved:' || v_download_id::text, 'pass_cap_fallback'
      );
    else
      v_balance := public.apply_credit_entry(
        p_user_id, -v_credit_cost, 'download', 'download', v_download_id::text,
        'download_reserved:' || v_download_id::text
      );
    end if;
    select id into v_credit_entry_id from public.credit_ledger
    where idempotency_key = 'download_reserved:' || v_download_id::text;
    update public.downloads set credit_entry_id = v_credit_entry_id where id = v_download_id;
  else
    select coalesce((select current_balance from public.credit_balances where user_id = p_user_id), 0) into v_balance;
  end if;

  return jsonb_build_object(
    'downloadId', v_download_id, 'status', 'reserved', 'authorizationType', v_authorization,
    'balance', coalesce(v_balance, 0), 'balanceAfter', coalesce(v_balance, 0), 'sufficient', true,
    'entitlementId', case when v_authorization = 'entitlement' then v_selection->>'entitlementId' else v_entitlement.id::text end,
    'creditCost', v_credit_cost, 'chargeCreditCost', case when v_authorization = 'credit' then v_credit_cost else 0 end,
    'unitCount', 1, 'characterCount', p_character_count, 'blocks', v_blocks,
    'passType', v_pass_type, 'capFallback', v_cap_fallback, 'ledgerReason', v_reason
  );
end;
$$;
-- cap_fallback is kept as a real column for replay/audit, not browser input.
revoke all on function public.reserve_translate_block_v3(uuid, integer, text, boolean) from public, anon, authenticated;
grant execute on function public.reserve_translate_block_v3(uuid, integer, text, boolean) to service_role;

-- The legacy four-argument RPC remains available to existing local callers.
-- The server route uses this bound wrapper so a retry with the same attempt key
-- but a different source/options revision cannot reuse its reservation.
create table if not exists public.translate_reservation_bindings (
  download_id uuid primary key references public.downloads(id) on delete cascade,
  request_hash text not null check (request_hash ~ '^[a-f0-9]{64}$'),
  created_at timestamptz not null default now()
);
alter table public.translate_reservation_bindings enable row level security;
revoke all on public.translate_reservation_bindings from public, anon, authenticated;
grant all on public.translate_reservation_bindings to service_role;

create or replace function public.reserve_translate_block_v3_bound(
  p_user_id uuid,
  p_character_count integer,
  p_idempotency_key text,
  p_quote boolean,
  p_request_hash text
) returns jsonb language plpgsql security definer set search_path = public, auth
as $$
declare
  v_result jsonb;
  v_download_id uuid;
  v_existing text;
begin
  if p_request_hash is null or p_request_hash !~ '^[a-f0-9]{64}$' then
    raise exception 'a valid Translate request hash is required';
  end if;
  v_result := public.reserve_translate_block_v3(
    p_user_id, p_character_count, p_idempotency_key, p_quote
  );
  if coalesce(p_quote, false) then return v_result; end if;
  v_download_id := (v_result->>'downloadId')::uuid;
  select request_hash into v_existing from public.translate_reservation_bindings
  where download_id = v_download_id;
  if found then
    if v_existing is distinct from p_request_hash then
      raise exception 'download idempotency key belongs to a different source';
    end if;
  else
    insert into public.translate_reservation_bindings (download_id, request_hash)
    values (v_download_id, p_request_hash);
  end if;
  return v_result;
end;
$$;
revoke all on function public.reserve_translate_block_v3_bound(uuid, integer, text, boolean, text) from public, anon, authenticated;
grant execute on function public.reserve_translate_block_v3_bound(uuid, integer, text, boolean, text) to service_role;

-- Preserve the existing credit reversal behavior and additionally return any
-- Translate pass-cap blocks when a reserved job fails. Completed downloads can
-- never be released, and a repeated release is idempotent.
create or replace function public.release_download(p_download_id uuid, p_user_id uuid)
returns jsonb language plpgsql security definer set search_path = public
as $$
declare
  v_download public.downloads%rowtype;
  v_entry public.credit_ledger%rowtype;
  v_balance integer;
  v_used integer;
  v_cap_key text;
begin
  select * into v_download from public.downloads where id = p_download_id for update;
  if not found or v_download.user_id is distinct from p_user_id then raise exception 'download not found'; end if;
  if v_download.status = 'consumed' then raise exception 'a consumed download cannot be released'; end if;
  if v_download.status = 'released' then
    select current_balance into v_balance from public.credit_balances where user_id = p_user_id;
    return jsonb_build_object('downloadId', v_download.id, 'status', 'released', 'balance', coalesce(v_balance, 0));
  end if;
  if v_download.status <> 'reserved' then raise exception 'download is not reserved'; end if;

  -- A released reservation must not leave a provider result that can be reused
  -- after its credit/cap reservation has been reversed.
  if v_download.tool = 'translate_block' then
    delete from public.translate_block_jobs
    where download_id = p_download_id and user_id = p_user_id;
  end if;

  v_cap_key := coalesce(
    v_download.cap_key,
    case when v_download.tool = 'translate_block' then 'translate_block' else null end
  );
  if v_download.authorization_type = 'entitlement' and v_cap_key is not null then
    select used_blocks into v_used from public.pass_cap_usage
    where user_id = p_user_id and pass_type = v_download.pass_type and tool = v_cap_key
      and period_start = v_download.cap_period_start for update;
    if not found or v_used < coalesce(v_download.cap_blocks, 1) then
      raise exception 'pass-cap usage is missing or inconsistent';
    end if;
    update public.pass_cap_usage set
      used_blocks = v_used - coalesce(v_download.cap_blocks, 1),
      updated_at = now()
    where user_id = p_user_id and pass_type = v_download.pass_type and tool = v_cap_key
      and period_start = v_download.cap_period_start;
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

-- Keep the existing completion semantics for ordinary downloads, but do not
-- let a Translate reservation be consumed without its reviewed provider result.
create or replace function public.complete_download(p_download_id uuid, p_user_id uuid)
returns boolean language plpgsql security definer set search_path = public, auth
as $$
declare
  v_download public.downloads%rowtype;
begin
  select * into v_download from public.downloads
  where id = p_download_id and user_id = p_user_id for update;
  if not found then return false; end if;
  if v_download.status = 'consumed' then return true; end if;
  if v_download.status <> 'reserved' then return false; end if;
  if v_download.tool = 'translate_block' and not exists (
    select 1 from public.translate_block_jobs
    where download_id = p_download_id and user_id = p_user_id and status = 'completed'
  ) then
    raise exception 'Translate provider job is not completed';
  end if;
  update public.downloads set status = 'consumed', consumed_at = now() where id = p_download_id;
  return true;
end;
$$;
revoke all on function public.complete_download(uuid, uuid) from public, anon, authenticated;
grant execute on function public.complete_download(uuid, uuid) to service_role;

create or replace function public.claim_translate_block_job(
  p_user_id uuid,
  p_download_id uuid,
  p_content_hash text,
  p_character_count integer
) returns jsonb language plpgsql security definer set search_path = public, auth
as $$
declare
  v_download public.downloads%rowtype;
  v_control public.provider_unit_controls%rowtype;
  v_job public.translate_block_jobs%rowtype;
  v_estimated numeric;
  v_spent numeric;
  v_blocks integer;
begin
  perform public.assert_translate_block_active('translate_block');
  if p_content_hash is null or p_content_hash !~ '^[a-f0-9]{64}$' or p_character_count is null or p_character_count < 1 then
    raise exception 'invalid Translate job binding';
  end if;
  select * into v_download from public.downloads
  where id = p_download_id and user_id = p_user_id for update;
  if not found or v_download.tool <> 'translate_block' or v_download.status <> 'reserved'
    or v_download.character_count is distinct from p_character_count or v_download.input_kind <> 'characters' then
    raise exception 'Translate reservation not found or changed';
  end if;
  select * into v_job from public.translate_block_jobs where download_id = p_download_id for update;
  if found then
    if v_job.user_id <> p_user_id or v_job.content_hash <> p_content_hash or v_job.character_count <> p_character_count then
      raise exception 'Translate job payload changed';
    end if;
    if v_job.status = 'completed' then
      return jsonb_build_object('cached', true, 'jobId', v_job.id, 'translatedText', v_job.translated_text);
    end if;
    raise exception 'Translate job is already in progress';
  end if;
  select * into v_control from public.provider_unit_controls where unit = 'translate_block' for update;
  v_blocks := ceil(p_character_count::numeric / 10000);
  v_estimated := v_control.measured_cost_usd * v_blocks;
  select coalesce(sum(estimated_cost_usd), 0) into v_spent from public.translate_block_jobs
  where status in ('reserved', 'completed') and created_at >= date_trunc('month', now());
  if v_spent + v_estimated > v_control.monthly_budget_usd then raise exception 'monthly Translate budget reached'; end if;
  insert into public.translate_block_jobs (download_id, user_id, content_hash, character_count, estimated_cost_usd)
  values (p_download_id, p_user_id, p_content_hash, p_character_count, v_estimated)
  returning * into v_job;
  return jsonb_build_object('cached', false, 'jobId', v_job.id);
end;
$$;
revoke all on function public.claim_translate_block_job(uuid, uuid, text, integer) from public, anon, authenticated;
grant execute on function public.claim_translate_block_job(uuid, uuid, text, integer) to service_role;

create or replace function public.complete_translate_block_job(
  p_job_id uuid,
  p_user_id uuid,
  p_translated_text text,
  p_actual_cost_usd numeric default null
) returns boolean language plpgsql security definer set search_path = public, auth
as $$
declare v_job public.translate_block_jobs%rowtype;
begin
  if p_translated_text is null or btrim(p_translated_text) = '' then raise exception 'translated text is required'; end if;
  select * into v_job from public.translate_block_jobs where id = p_job_id and user_id = p_user_id for update;
  if not found or v_job.status <> 'reserved' then raise exception 'Translate job is not reserved'; end if;
  update public.translate_block_jobs set status = 'completed', translated_text = p_translated_text,
    actual_cost_usd = p_actual_cost_usd, completed_at = now() where id = v_job.id;
  return true;
end;
$$;
revoke all on function public.complete_translate_block_job(uuid, uuid, text, numeric) from public, anon, authenticated;
grant execute on function public.complete_translate_block_job(uuid, uuid, text, numeric) to service_role;

create or replace function public.release_translate_block_job(p_download_id uuid, p_user_id uuid)
returns boolean language plpgsql security definer set search_path = public, auth
as $$
begin
  delete from public.translate_block_jobs
  where download_id = p_download_id and user_id = p_user_id and status = 'reserved';
  return true;
end;
$$;
revoke all on function public.release_translate_block_job(uuid, uuid) from public, anon, authenticated;
grant execute on function public.release_translate_block_job(uuid, uuid) to service_role;

create or replace function public.claim_translate_free(
  p_user_id uuid,
  p_ip_hash text,
  p_characters integer
) returns uuid language plpgsql security definer set search_path = public, auth
as $$
declare v_id uuid; v_count integer; v_daily integer;
begin
  if p_characters is null or p_characters < 1 or p_characters > 100000 then raise exception 'invalid character count'; end if;
  if p_ip_hash is null or p_ip_hash !~ '^[a-f0-9]{64}$' then raise exception 'a valid IP rate-limit key is required'; end if;
  perform pg_advisory_xact_lock(hashtext('applykit:translate-usage-ip'), hashtext(p_ip_hash));
  perform pg_advisory_xact_lock(hashtext('applykit:translate-usage-user'), hashtext(coalesce(p_user_id::text, '')));
  select count(*) into v_count from public.translate_free_usage
  where ip_hash = p_ip_hash and created_at >= now() - interval '1 hour';
  if v_count >= 10 then raise exception 'IP translation rate limit reached'; end if;
  if p_user_id is null then
    if p_characters > 1000 then raise exception 'guest free translation is limited to 1,000 Unicode characters'; end if;
  else
    if not exists (select 1 from auth.users where id = p_user_id and email_confirmed_at is not null) then
      raise exception 'confirmed user required';
    end if;
    if p_characters > 5000 then raise exception 'account free translation is limited to 5,000 Unicode characters per request'; end if;
    select coalesce(sum(characters), 0) into v_daily from public.translate_free_usage
    where user_id = p_user_id and kind = 'free' and created_at >= date_trunc('day', now());
    if v_daily + p_characters > 25000 then raise exception 'account daily free allowance reached'; end if;
  end if;
  insert into public.translate_free_usage (user_id, ip_hash, characters) values (p_user_id, p_ip_hash, p_characters) returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.claim_translate_free(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.claim_translate_free(uuid, text, integer) to service_role;

create or replace function public.release_translate_free(p_usage_id uuid, p_user_id uuid, p_ip_hash text)
returns boolean language plpgsql security definer set search_path = public, auth
as $$
begin
  delete from public.translate_free_usage
  where id = p_usage_id and ((p_user_id is not null and user_id = p_user_id) or (p_user_id is null and user_id is null and ip_hash = p_ip_hash));
  return true;
end;
$$;
revoke all on function public.release_translate_free(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.release_translate_free(uuid, uuid, text) to service_role;

-- A prior local draft returned integer from this two-argument RPC. PostgreSQL
-- cannot change a function return type with CREATE OR REPLACE. Recreate only
-- this function; deliberately do not CASCADE into any dependent object.
drop function if exists public.claim_translate_preview(uuid, text);
create function public.claim_translate_preview(p_user_id uuid, p_ip_hash text)
returns jsonb language plpgsql security definer set search_path = public, auth
as $$
declare v_count integer; v_ip_count integer; v_id uuid;
begin
  if p_user_id is null or not exists (select 1 from auth.users where id = p_user_id and email_confirmed_at is not null) then
    raise exception 'confirmed user required';
  end if;
  if p_ip_hash is null or p_ip_hash !~ '^[a-f0-9]{64}$' then raise exception 'a valid IP rate-limit key is required'; end if;
  perform pg_advisory_xact_lock(hashtext('applykit:translate-usage-ip'), hashtext(p_ip_hash));
  perform pg_advisory_xact_lock(hashtext('applykit:translate-usage-user'), hashtext(p_user_id::text));
  select count(*) into v_ip_count from public.translate_free_usage
  where ip_hash = p_ip_hash and created_at >= now() - interval '1 hour';
  if v_ip_count >= 10 then raise exception 'IP preview rate limit reached'; end if;
  select count(*) into v_count from public.translate_free_usage
  where user_id = p_user_id and kind = 'preview' and created_at >= date_trunc('day', now());
  if v_count >= 3 then raise exception 'daily preview limit reached'; end if;
  insert into public.translate_free_usage (user_id, ip_hash, characters, kind) values (p_user_id, p_ip_hash, 1, 'preview') returning id into v_id;
  return jsonb_build_object('usageId', v_id, 'remaining', 3 - v_count - 1);
end;
$$;
revoke all on function public.claim_translate_preview(uuid, text) from public, anon, authenticated;
grant execute on function public.claim_translate_preview(uuid, text) to service_role;

create or replace function public.save_translate_glossary(
  p_user_id uuid,
  p_terms jsonb,
  p_do_not_translate jsonb
) returns void language plpgsql security definer set search_path = public, auth
as $$
begin
  if p_user_id is null or not exists (select 1 from auth.users where id = p_user_id and email_confirmed_at is not null) then
    raise exception 'confirmed user required';
  end if;
  if p_terms is null or p_do_not_translate is null
    or jsonb_typeof(p_terms) <> 'array' or jsonb_typeof(p_do_not_translate) <> 'array'
    or jsonb_array_length(p_terms) > 200 or jsonb_array_length(p_do_not_translate) > 200 then
    raise exception 'glossary supports at most 200 terms and 200 do-not-translate terms';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_terms) as item(value)
    where not (
      (jsonb_typeof(item.value) = 'string' and btrim(item.value #>> '{}') <> '' and length(item.value #>> '{}') <= 200)
      or (jsonb_typeof(item.value) = 'object'
        and jsonb_typeof(item.value->'source') = 'string'
        and jsonb_typeof(item.value->'target') = 'string'
        and btrim(item.value->>'source') <> '' and btrim(item.value->>'target') <> ''
        and length(item.value->>'source') <= 200 and length(item.value->>'target') <= 200)
    )
  ) or exists (
    select 1 from jsonb_array_elements(p_do_not_translate) as item(value)
    where jsonb_typeof(item.value) <> 'string' or btrim(item.value #>> '{}') = '' or length(item.value #>> '{}') > 200
  ) then
    raise exception 'glossary entries must be strings or source/target objects of at most 200 characters';
  end if;
  insert into public.translate_glossaries (user_id, terms, do_not_translate, updated_at)
  values (p_user_id, p_terms, p_do_not_translate, now())
  on conflict (user_id) do update set terms = excluded.terms, do_not_translate = excluded.do_not_translate, updated_at = now();
end;
$$;
revoke all on function public.save_translate_glossary(uuid, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.save_translate_glossary(uuid, jsonb, jsonb) to service_role;

-- Final shared pass-stacking policy. The earlier Translate-only selector is
-- replaced below so ordinary exports and Translate use the same order, caps,
-- and credit fallback. No provider unit is activated by this migration.
alter table public.downloads add column if not exists cap_key text;

insert into public.pass_cap_config (pass_type, tool, cap_blocks, interval_days) values
  ('job-search-pass', 'individual_ai_background_images', 50, 30),
  ('job-search-pass', 'advanced_grammar_documents', 10, 30),
  ('job-search-pass', 'translate_block', 6, 30),
  ('student-pass', 'plagiarism_reports', 15, 90),
  ('student-pass', 'essays', 15, 90),
  ('student-pass', 'paraphrase_documents', 15, 90),
  ('student-pass', 'advanced_grammar_documents', 30, 90),
  ('student-pass', 'summary_flashcard_test_generations', 30, 90),
  ('student-pass', 'translate_block', 10, 90),
  ('general-pass', 'plagiarism_reports', 20, 90),
  ('general-pass', 'essays', 20, 90),
  ('general-pass', 'translate_block', 20, 90),
  ('general-pass', 'ai_generations_combined', 50, 90),
  ('general-pass', 'advanced_grammar_documents', 50, 90),
  ('general-pass', 'individual_ai_background_images', 100, 90),
  ('general-pass', 'batch_ai_background_images', 20, 90),
  ('general-pass', 'niche_searches', 30, 90)
on conflict (pass_type, tool) do update set
  cap_blocks = excluded.cap_blocks, interval_days = excluded.interval_days;

-- A cap key is shared by tools that belong to one combined allowance. The
-- download row retains the actual tool; pass_cap_usage retains the cap key.
create or replace function public.pass_cap_key_for(p_pass_type text, p_tool text)
returns text language plpgsql immutable set search_path = public
as $$
declare
  v_pass text := case
    when p_pass_type in ('general-pass', 'all-access-pass', 'all_access_pass_90d') then 'general-pass'
    when p_pass_type in ('job-search-pass', 'job_search_pass_30d') then 'job-search-pass'
    when p_pass_type in ('student-pass', 'student_pass_90d') then 'student-pass'
    else p_pass_type end;
begin
  return case
    when v_pass = 'job-search-pass' then case p_tool
      when 'ai-background-full' then 'individual_ai_background_images'
      when 'advanced-grammar' then 'advanced_grammar_documents'
      when 'translate_block' then 'translate_block'
      else null end
    when v_pass = 'student-pass' then case p_tool
      when 'plagiarism-report' then 'plagiarism_reports'
      when 'ai-essay' then 'essays'
      when 'paraphraser' then 'paraphrase_documents'
      when 'advanced-grammar' then 'advanced_grammar_documents'
      when 'ai-summary' then 'summary_flashcard_test_generations'
      when 'ai-flashcards' then 'summary_flashcard_test_generations'
      when 'ai-practice-test' then 'summary_flashcard_test_generations'
      when 'flashcard-pdf' then 'summary_flashcard_test_generations'
      when 'translate_block' then 'translate_block'
      else null end
    when v_pass = 'general-pass' then case p_tool
      when 'plagiarism-report' then 'plagiarism_reports'
      when 'ai-essay' then 'essays'
      when 'translate_block' then 'translate_block'
      when 'advanced-grammar' then 'advanced_grammar_documents'
      when 'ai-background-full' then 'individual_ai_background_images'
      when 'ai-background-batch' then 'batch_ai_background_images'
      when 'niche-report' then 'niche_searches'
      when 'ai-summary' then 'ai_generations_combined'
      when 'ai-flashcards' then 'ai_generations_combined'
      when 'ai-practice-test' then 'ai_generations_combined'
      when 'paraphraser' then 'ai_generations_combined'
      else null end
    else null end;
end;
$$;

-- Select an active product pass in General -> Job/Student -> credits order.
-- The JSON shape is shared by ordinary downloads and the Translate selector.
create or replace function public.select_download_pass(
  p_user_id uuid,
  p_tool text,
  p_blocks integer
) returns jsonb language plpgsql security definer set search_path = public, auth
as $$
declare
  v_entitlement public.entitlements%rowtype;
  v_cap public.pass_cap_config%rowtype;
  v_usage public.pass_cap_usage%rowtype;
  v_pass_type text;
  v_cap_key text;
  v_period timestamptz;
  v_used integer;
  v_exhausted boolean := false;
begin
  if p_user_id is null or p_tool is null or p_blocks is null or p_blocks < 1 then
    raise exception 'valid pass selection input is required';
  end if;
  for v_entitlement in
    select * from public.entitlements
    where user_id = p_user_id and status = 'active'
      and starts_at <= now() and (ends_at is null or ends_at > now())
    order by case
      when product_pass_type in ('general-pass', 'all-access-pass', 'all_access_pass_90d') then 0
      when product_pass_type in ('job-search-pass', 'job_search_pass_30d') then 1
      when product_pass_type in ('student-pass', 'student_pass_90d') then 2
      else 3
    end, ends_at desc nulls last, starts_at desc
    for update
  loop
    v_pass_type := case
      when v_entitlement.product_pass_type in ('general-pass', 'all-access-pass', 'all_access_pass_90d') then 'general-pass'
      when v_entitlement.product_pass_type in ('job-search-pass', 'job_search_pass_30d') then 'job-search-pass'
      when v_entitlement.product_pass_type in ('student-pass', 'student_pass_90d') then 'student-pass'
      else v_entitlement.product_pass_type end;
    if not exists (
      select 1 from public.download_tool_scopes
      where tool = p_tool
        and (v_entitlement.product_pass_type = any(coalesce(allowed_pass_types, '{}'::text[]))
          or v_pass_type = any(coalesce(allowed_pass_types, '{}'::text[])))
    ) then
      continue;
    end if;
    v_cap_key := public.pass_cap_key_for(v_pass_type, p_tool);
    if v_cap_key is null then
      return jsonb_build_object(
        'selected', true, 'entitlementId', v_entitlement.id, 'passType', v_pass_type,
        'capKey', null, 'periodStart', null, 'usedBlocks', 0,
        'remainingBlocks', null, 'capExhausted', v_exhausted
      );
    end if;
    select * into v_cap from public.pass_cap_config
    where pass_type = v_pass_type and tool = v_cap_key;
    if not found then
      raise exception 'pass cap configuration is missing for % / %', v_pass_type, v_cap_key;
    end if;
    v_period := v_entitlement.starts_at;
    perform pg_advisory_xact_lock(
      hashtext('applykit:pass-cap'),
      hashtext(p_user_id::text || ':' || v_pass_type || ':' || v_cap_key || ':' || v_period::text)
    );
    select * into v_usage from public.pass_cap_usage
    where user_id = p_user_id and pass_type = v_pass_type and tool = v_cap_key
      and period_start = v_period
    for update;
    v_used := coalesce(v_usage.used_blocks, 0);
    if v_used + p_blocks <= v_cap.cap_blocks then
      return jsonb_build_object(
        'selected', true, 'entitlementId', v_entitlement.id, 'passType', v_pass_type,
        'capKey', v_cap_key, 'capBlocks', v_cap.cap_blocks, 'usedBlocks', v_used,
        'remainingBlocks', v_cap.cap_blocks - v_used - p_blocks,
        'periodStart', v_period, 'capExhausted', v_exhausted
      );
    end if;
    v_exhausted := true;
  end loop;
  return jsonb_build_object('selected', false, 'capExhausted', v_exhausted);
end;
$$;
revoke all on function public.select_download_pass(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.select_download_pass(uuid, text, integer) to service_role;

-- Keep the existing Translate RPC signature while sharing the final policy.
create or replace function public.select_translate_pass(
  p_user_id uuid,
  p_blocks integer
) returns jsonb language plpgsql security definer set search_path = public, auth
as $$
begin
  return public.select_download_pass(p_user_id, 'translate_block', p_blocks);
end;
$$;
revoke all on function public.select_translate_pass(uuid, integer) from public, anon, authenticated;
grant execute on function public.select_translate_pass(uuid, integer) to service_role;

-- Replace the ordinary reservation implementation with the same selection and
-- compensation rules. Translate continues through its character-bound RPC.
create or replace function public.reserve_download_v3(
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
  v_entitlement public.entitlements%rowtype;
  v_selection jsonb;
  v_download_id uuid;
  v_credit_entry_id uuid;
  v_entitlement_id uuid;
  v_balance integer;
  v_balance_after integer;
  v_credit_cost integer;
  v_credit_cost_numeric numeric;
  v_authorization text;
  v_pass_type text;
  v_cap_key text;
  v_period timestamptz;
  v_cap_request integer;
  v_cap_fallback boolean := false;
  v_reason text := 'download';
  v_sufficient boolean;
begin
  if p_user_id is null then raise exception 'user is required'; end if;
  select * into v_scope from public.download_tool_scopes where tool = p_tool;
  if not found then raise exception 'unsupported download tool'; end if;
  if not v_scope.available then raise exception 'this paid output is not available yet'; end if;
  if p_tool = 'translate_block' then
    raise exception 'Translate requires the character-bound reservation RPC';
  end if;
  if p_tool in ('plagiarism-report', 'ai-essay', 'advanced-grammar', 'ai-summary', 'ai-flashcards', 'ai-practice-test', 'paraphraser', 'translate-pdf') then
    if not exists (select 1 from pg_tables where schemaname = 'public' and tablename = 'provider_unit_controls') then
      raise exception 'provider controls are not configured';
    end if;
    perform public.assert_provider_unit_active(p_tool);
  end if;
  if p_tool = 'application-bundle-export' then
    raise exception 'application bundle downloads require reserve_application_bundle_v2';
  end if;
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

  if not coalesce(p_quote, false) then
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
        'ledgerReason', case when coalesce(v_download.cap_fallback, false) then 'pass_cap_fallback' else 'download' end
      );
    end if;
  end if;

  -- Owner-created access grants retain their existing priority. Product passes
  -- then use General first, followed by the specific in-scope pass.
  select * into v_entitlement from public.entitlements
  where user_id = p_user_id and status = 'active' and starts_at <= now()
    and product_pass_type in ('email-access-unlimited', 'email-access:' || p_tool)
    and (ends_at is null or ends_at > now())
  order by ends_at desc nulls last limit 1 for update;
  if v_entitlement.id is not null then
    v_selection := jsonb_build_object(
      'selected', true, 'entitlementId', v_entitlement.id,
      'passType', v_entitlement.product_pass_type, 'capKey', null,
      'periodStart', null, 'usedBlocks', 0, 'capExhausted', false
    );
  else
    v_cap_request := case when p_tool in ('ai-background-full', 'ai-background-batch') then p_unit_count else 1 end;
    v_selection := public.select_download_pass(p_user_id, p_tool, v_cap_request);
  end if;

  v_entitlement_id := nullif(v_selection->>'entitlementId', '')::uuid;
  v_cap_key := nullif(v_selection->>'capKey', '');
  v_period := nullif(v_selection->>'periodStart', '')::timestamptz;
  if coalesce(v_selection->>'selected', 'false') = 'true' then
    v_authorization := 'entitlement';
    v_pass_type := v_selection->>'passType';
  else
    v_authorization := 'credit';
    v_pass_type := null;
    v_cap_key := null;
    v_period := null;
    v_cap_fallback := coalesce((v_selection->>'capExhausted')::boolean, false);
    v_reason := case when v_cap_fallback then 'pass_cap_fallback' else 'download' end;
  end if;

  select coalesce((select current_balance from public.credit_balances where user_id = p_user_id), 0)
    into v_balance;
  if coalesce(p_quote, false) then
    v_sufficient := v_authorization <> 'credit' or v_balance >= v_credit_cost;
    v_balance_after := case when v_authorization = 'credit' and v_sufficient then v_balance - v_credit_cost
      when v_authorization = 'credit' then null else v_balance end;
    return jsonb_build_object(
      'quote', true, 'tool', p_tool, 'label', v_scope.label,
      'authorizationType', v_authorization, 'creditCost', v_credit_cost,
      'chargeCreditCost', case when v_authorization = 'credit' then v_credit_cost else 0 end,
      'balance', coalesce(v_balance, 0), 'balanceAfter', v_balance_after,
      'sufficient', v_sufficient, 'entitlementId', v_entitlement_id,
      'passType', v_pass_type, 'unitCount', p_unit_count,
      'pageCount', case when v_scope.input_kind = 'pages' then p_page_count else null end,
      'wordCount', case when v_scope.input_kind = 'words' then p_page_count else null end,
      'capFallback', v_cap_fallback, 'ledgerReason', v_reason, 'capKey', v_cap_key
    );
  end if;

  v_download_id := gen_random_uuid();
  insert into public.downloads (
    id, user_id, spec_slug, tool, preview_or_full, status, authorization_type,
    idempotency_key, unit_count, page_count, credit_cost, pass_type, input_kind,
    cap_fallback, cap_key, cap_period_start, cap_blocks
  ) values (
    v_download_id, p_user_id, p_spec_slug, p_tool, 'full', 'reserved', v_authorization,
    p_idempotency_key, p_unit_count, p_page_count, v_credit_cost, v_pass_type, v_scope.input_kind,
    v_cap_fallback, v_cap_key, v_period,
    case when v_authorization = 'entitlement' and v_cap_key is not null then v_cap_request else null end
  );

  if v_authorization = 'credit' then
    if v_cap_fallback then
      v_balance := public.apply_credit_entry_with_reason(
        p_user_id, -v_credit_cost, 'download', 'download', v_download_id::text,
        'download_reserved:' || v_download_id::text, 'pass_cap_fallback'
      );
    else
      v_balance := public.apply_credit_entry(
        p_user_id, -v_credit_cost, 'download', 'download', v_download_id::text,
        'download_reserved:' || v_download_id::text
      );
    end if;
    select id into v_credit_entry_id from public.credit_ledger
    where idempotency_key = 'download_reserved:' || v_download_id::text;
    update public.downloads set credit_entry_id = v_credit_entry_id where id = v_download_id;
    v_balance_after := v_balance;
  elsif v_cap_key is not null then
    insert into public.pass_cap_usage (user_id, pass_type, tool, period_start, used_blocks, updated_at)
    values (p_user_id, v_pass_type, v_cap_key, v_period, v_cap_request, now())
    on conflict (user_id, pass_type, tool, period_start) do update set
      used_blocks = public.pass_cap_usage.used_blocks + v_cap_request, updated_at = now();
    select coalesce((select current_balance from public.credit_balances where user_id = p_user_id), 0)
      into v_balance;
    v_balance_after := v_balance;
  else
    select coalesce((select current_balance from public.credit_balances where user_id = p_user_id), 0)
      into v_balance;
    v_balance_after := v_balance;
  end if;
  v_sufficient := true;

  return jsonb_build_object(
    'downloadId', v_download_id, 'status', 'reserved', 'authorizationType', v_authorization,
    'balance', coalesce(v_balance, 0), 'balanceAfter', coalesce(v_balance_after, 0),
    'sufficient', v_sufficient, 'entitlementId', v_entitlement_id,
    'creditCost', v_credit_cost,
    'chargeCreditCost', case when v_authorization = 'credit' then v_credit_cost else 0 end,
    'unitCount', p_unit_count,
    'pageCount', case when v_scope.input_kind = 'pages' then p_page_count else null end,
    'wordCount', case when v_scope.input_kind = 'words' then p_page_count else null end,
    'passType', v_pass_type, 'capFallback', v_cap_fallback,
    'ledgerReason', v_reason, 'capKey', v_cap_key
  );
end;
$$;
revoke all on function public.reserve_download_v3(uuid, text, text, text, integer, integer, boolean) from public, anon, authenticated;
grant execute on function public.reserve_download_v3(uuid, text, text, text, integer, integer, boolean) to service_role;
