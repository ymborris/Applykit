-- ApplyKit Phase 3 AI generation unlock path.
-- Apply locally after 000017. Nothing here activates a provider unit by
-- itself: every unit stays locked until the founder records a measured-cost
-- spike, evidence, and a positive budget through the admin RPCs below.
-- No remote application, credentials, or deployment are changed by this file.

-- Word-block scopes for the implemented AI units. Fail-closed: available
-- flips to true only through set_ai_unit_control activation.
insert into public.download_tool_scopes (
  tool, label, pricing_mode, credit_cost, page_block_size, max_unit_count,
  max_page_count, allowed_pass_types, requires_spec, available, input_kind
) values
  ('plagiarism-report', 'Full web-similarity report', 'per_page_block', 1, 3000, 1, 2147483647, array['student-pass', 'general-pass'], false, false, 'words'),
  ('ai-essay', 'AI Essay Writer', 'per_page_block', 1, 2000, 1, 2000, array['student-pass', 'general-pass'], false, false, 'words'),
  ('advanced-grammar', 'Advanced Grammar rewrite', 'per_page_block', 1, 2000, 1, 2000, array['job-search-pass', 'student-pass', 'general-pass'], false, false, 'words'),
  ('ai-summary', 'AI Summary of document', 'per_page_block', 1, 5000, 1, 5000, array['student-pass', 'general-pass'], false, false, 'words'),
  ('ai-flashcards', 'AI Flashcards from long source', 'per_page_block', 1, 5000, 1, 5000, array['student-pass', 'general-pass'], false, false, 'words'),
  ('ai-practice-test', 'AI Practice Test from long source', 'per_page_block', 1, 5000, 1, 5000, array['student-pass', 'general-pass'], false, false, 'words'),
  ('paraphraser', 'Paraphraser', 'per_page_block', 1, 1000, 1, 1000, array['student-pass', 'general-pass'], false, false, 'words'),
  ('seller-keyword-ai', 'Seller keyword research assistant', 'per_pack', 1, null, 1, null, array['seller-pro', 'general-pass'], false, false, 'words'),
  ('listing-improver', 'Listing improver', 'per_pack', 1, null, 1, null, array['seller-pro', 'general-pass'], false, false, 'words'),
  ('review-insights-ai', 'Review insights AI summary', 'per_pack', 1, null, 1, null, array['seller-pro', 'general-pass'], false, false, 'words')
on conflict (tool) do update set
  label = excluded.label, pricing_mode = excluded.pricing_mode,
  page_block_size = excluded.page_block_size, max_unit_count = excluded.max_unit_count,
  max_page_count = excluded.max_page_count, allowed_pass_types = excluded.allowed_pass_types,
  requires_spec = false, input_kind = excluded.input_kind;
-- Availability and credit_cost are intentionally NOT overwritten on replay:
-- an admin's reviewed activation must survive a migration re-run.

-- Owner-created email-access grants use this catalog as the availability check.
insert into public.access_tool_catalog (tool, label, available)
select tool, label, available from public.download_tool_scopes
where tool in ('plagiarism-report', 'ai-essay', 'advanced-grammar', 'ai-summary',
  'ai-flashcards', 'ai-practice-test', 'paraphraser', 'seller-keyword-ai',
  'listing-improver', 'review-insights-ai')
on conflict (tool) do update set label = excluded.label, available = excluded.available;

-- Confirmed owners skip the product charge for implemented AI units; the
-- provider activation gate still applies to everyone, owners included.
insert into public.owner_tool_catalog (tool, label)
select tool, label from public.download_tool_scopes
where tool in ('plagiarism-report', 'ai-essay', 'advanced-grammar', 'ai-summary',
  'ai-flashcards', 'ai-practice-test', 'paraphraser', 'seller-keyword-ai',
  'listing-improver', 'review-insights-ai')
on conflict (tool) do nothing;

insert into public.provider_unit_controls (unit) values
  ('seller-keyword-ai'), ('listing-improver'), ('review-insights-ai')
on conflict (unit) do nothing;

-- Exact-input generation cache: only the hash, provider, model, and output are
-- stored; source text is never persisted. A cache hit serves the identical
-- input without a second provider call or additional budget spend.
create table if not exists public.ai_generation_cache (
  unit text not null,
  input_hash text not null check (input_hash ~ '^[a-f0-9]{64}$'),
  provider text not null,
  model text,
  output text not null,
  created_at timestamptz not null default now(),
  primary key (unit, input_hash)
);
alter table public.ai_generation_cache enable row level security;
revoke all on table public.ai_generation_cache from public, anon, authenticated;
grant all on table public.ai_generation_cache to service_role;

create or replace function public.get_ai_generation_cache(p_unit text, p_input_hash text)
returns text language plpgsql security definer set search_path = public
as $$
declare
  v_output text;
begin
  if p_input_hash is null or p_input_hash !~ '^[a-f0-9]{64}$' then return null; end if;
  select output into v_output from public.ai_generation_cache
  where unit = p_unit and input_hash = p_input_hash;
  return v_output;
end;
$$;
revoke all on function public.get_ai_generation_cache(text, text) from public, anon, authenticated;
grant execute on function public.get_ai_generation_cache(text, text) to service_role;

create or replace function public.put_ai_generation_cache(
  p_unit text, p_input_hash text, p_provider text, p_model text, p_output text
) returns boolean language plpgsql security definer set search_path = public
as $$
begin
  if p_input_hash is null or p_input_hash !~ '^[a-f0-9]{64}$' then raise exception 'invalid cache key'; end if;
  if p_output is null or btrim(p_output) = '' then raise exception 'empty AI output cannot be cached'; end if;
  insert into public.ai_generation_cache (unit, input_hash, provider, model, output)
  values (p_unit, p_input_hash, left(p_provider, 40), left(p_model, 120), p_output)
  on conflict (unit, input_hash) do nothing;
  return true;
end;
$$;
revoke all on function public.put_ai_generation_cache(text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.put_ai_generation_cache(text, text, text, text, text) to service_role;

-- Founder-editable global monthly AI budget (kill-switch). A single row keeps
-- the cap race-free under an explicit row lock taken by the claim functions.
create table if not exists public.ai_budget_settings (
  id boolean primary key default true check (id = true),
  monthly_budget_usd numeric not null default 25 check (monthly_budget_usd >= 0),
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now()
);
insert into public.ai_budget_settings (id) values (true) on conflict (id) do nothing;
alter table public.ai_budget_settings enable row level security;
revoke all on table public.ai_budget_settings from public, anon, authenticated;
grant all on table public.ai_budget_settings to service_role;

create or replace function public.set_ai_budget_settings(p_monthly_budget_usd numeric)
returns jsonb language plpgsql security definer set search_path = public, auth
as $$
begin
  perform public.assert_admin_owner();
  if p_monthly_budget_usd is null or p_monthly_budget_usd < 0 then
    raise exception 'a non-negative monthly AI budget is required';
  end if;
  update public.ai_budget_settings
  set monthly_budget_usd = p_monthly_budget_usd, updated_by = auth.uid(), updated_at = now()
  where id = true;
  return jsonb_build_object('monthlyBudgetUsd', p_monthly_budget_usd);
end;
$$;
revoke all on function public.set_ai_budget_settings(numeric) from public, anon, authenticated;
grant execute on function public.set_ai_budget_settings(numeric) to authenticated, service_role;

create or replace function public.get_ai_budget_settings()
returns jsonb language plpgsql security definer set search_path = public, auth
as $$
declare
  v_row public.ai_budget_settings%rowtype;
begin
  perform public.assert_admin_owner();
  select * into v_row from public.ai_budget_settings where id = true;
  return jsonb_build_object(
    'monthlyBudgetUsd', v_row.monthly_budget_usd,
    'updatedAt', v_row.updated_at,
    'updatedBy', v_row.updated_by
  );
end;
$$;
revoke all on function public.get_ai_budget_settings() from public, anon, authenticated;
grant execute on function public.get_ai_budget_settings() to authenticated, service_role;

-- Owner-only activation for the implemented AI units. The measured-cost margin
-- tariff (1 credit <= $0.35, 2 credits $0.36-$0.75) is recomputed, never
-- trusted from the caller. Translate keeps its extra layout-sample evidence.
create or replace function public.set_ai_unit_control(
  p_unit text,
  p_status text,
  p_spike_status text,
  p_measured_cost_usd numeric,
  p_evidence jsonb,
  p_monthly_budget_usd numeric
) returns jsonb language plpgsql security definer set search_path = public, auth
as $$
declare
  v_expected integer;
  v_evidence jsonb := coalesce(p_evidence, '{}'::jsonb);
begin
  perform public.assert_admin_owner();
  if p_unit not in ('plagiarism-report', 'ai-essay', 'advanced-grammar', 'ai-summary',
    'ai-flashcards', 'ai-practice-test', 'paraphraser', 'seller-keyword-ai',
    'listing-improver', 'review-insights-ai', 'translate_block') then
    raise exception 'unknown AI provider unit';
  end if;
  if p_status not in ('locked', 'active', 'inactive') or p_spike_status not in ('pending', 'passed', 'failed') then
    raise exception 'invalid AI provider control state';
  end if;
  if p_measured_cost_usd is not null and (p_measured_cost_usd < 0 or p_measured_cost_usd > 0.75) then
    raise exception 'measured provider cost must be between 0 and 0.75 USD';
  end if;
  if p_monthly_budget_usd is null or p_monthly_budget_usd < 0 then raise exception 'a non-negative monthly budget is required'; end if;
  if p_status = 'active' then
    if p_spike_status <> 'passed' or p_measured_cost_usd is null or p_monthly_budget_usd <= 0
      or coalesce(v_evidence->>'cost_spike_passed', 'false') <> 'true' then
      raise exception 'activating an AI unit requires a passed spike, measured cost, evidence, and a positive budget';
    end if;
    if p_unit = 'translate_block' and coalesce(v_evidence->>'layout_sample_reviewed', 'false') <> 'true' then
      raise exception 'Translate activation additionally requires a reviewed layout sample';
    end if;
    v_expected := case when p_measured_cost_usd <= 0.35 then 1 else 2 end;
  else
    v_expected := null;
  end if;
  update public.provider_unit_controls set
    status = p_status, spike_status = p_spike_status, measured_cost_usd = p_measured_cost_usd,
    credit_cost = v_expected, evidence = v_evidence, monthly_budget_usd = p_monthly_budget_usd,
    updated_by = auth.uid(), updated_at = now()
  where unit = p_unit;
  update public.download_tool_scopes set available = (p_status = 'active'),
    credit_cost = coalesce(v_expected, 1) where tool = p_unit;
  update public.access_tool_catalog set available = (p_status = 'active') where tool = p_unit;
  return jsonb_build_object('unit', p_unit, 'status', p_status, 'creditCost', v_expected);
end;
$$;
revoke all on function public.set_ai_unit_control(text, text, text, numeric, jsonb, numeric) from public, anon, authenticated;
grant execute on function public.set_ai_unit_control(text, text, text, numeric, jsonb, numeric) to authenticated, service_role;

-- Free paraphrase previews stay account-gated, rate-limited, and budget-counted.
create table if not exists public.ai_text_previews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  unit text not null,
  estimated_cost_usd numeric not null default 0 check (estimated_cost_usd >= 0),
  created_at timestamptz not null default now()
);
create index if not exists ai_text_previews_user_idx on public.ai_text_previews(user_id, created_at desc);
alter table public.ai_text_previews enable row level security;
revoke all on table public.ai_text_previews from public, anon, authenticated;
grant all on table public.ai_text_previews to service_role;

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
  if p_unit not in ('paraphraser', 'seller-keyword-ai', 'listing-improver', 'review-insights-ai') then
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

-- Global-budget wrapper around the per-unit claim. Locking the single budget
-- row serializes cross-unit claims; the per-unit budget check inside
-- claim_provider_unit_usage still applies. Delegates idempotency and the
-- download-binding checks unchanged.
create or replace function public.claim_ai_generation(
  p_user_id uuid,
  p_download_id uuid,
  p_unit text,
  p_idempotency_key text,
  p_input_count integer
) returns uuid language plpgsql security definer set search_path = public, auth
as $$
declare
  v_budget numeric;
  v_spent numeric;
  v_usage_id uuid;
  v_row record;
  v_control public.provider_unit_controls%rowtype;
  v_scope public.download_tool_scopes%rowtype;
  v_estimated numeric;
begin
  select * into v_row from public.ai_budget_settings where id = true for update;
  select coalesce(v_row.monthly_budget_usd, 0) into v_budget;
  -- The candidate estimate uses the same database tariff as the per-unit claim.
  select * into v_control from public.provider_unit_controls where unit = p_unit;
  select * into v_scope from public.download_tool_scopes where tool = p_unit;
  if v_control.measured_cost_usd is null or v_scope.page_block_size is null or v_scope.page_block_size < 1 then
    raise exception 'provider unit is locked or inactive';
  end if;
  v_estimated := v_control.measured_cost_usd * ceil(p_input_count::numeric / v_scope.page_block_size);
  select coalesce(sum(estimated_cost_usd), 0) into v_spent
  from public.provider_unit_usage where status in ('reserved', 'completed', 'review')
    and created_at >= date_trunc('month', now());
  select v_spent + coalesce((select sum(estimated_cost_usd) from public.translate_block_jobs
    where status in ('reserved', 'completed') and created_at >= date_trunc('month', now())), 0)
  into v_spent;
  select v_spent + coalesce((select sum(estimated_cost_usd) from public.ai_text_previews
    where created_at >= date_trunc('month', now())), 0) into v_spent;
  if v_spent + v_estimated > v_budget then raise exception 'monthly AI budget reached'; end if;
  v_usage_id := public.claim_provider_unit_usage(p_user_id, p_download_id, p_unit, p_idempotency_key, p_input_count);
  return v_usage_id;
end;
$$;
revoke all on function public.claim_ai_generation(uuid, uuid, text, text, integer) from public, anon, authenticated;
grant execute on function public.claim_ai_generation(uuid, uuid, text, text, integer) to service_role;
