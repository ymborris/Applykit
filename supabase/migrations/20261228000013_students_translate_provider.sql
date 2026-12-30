-- ApplyKit v2 private student/seller records, Translate preview limits, and
-- fail-closed provider-unit controls. Apply to ApplyKit only after 000012.
-- No provider credentials, live product activation, or deployment are changed.

create table if not exists public.pdf_translate_previews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  page integer not null default 1 check (page = 1),
  created_at timestamptz not null default now()
);
create index if not exists pdf_translate_previews_user_created_idx
  on public.pdf_translate_previews(user_id, created_at desc);
alter table public.pdf_translate_previews enable row level security;
revoke all on public.pdf_translate_previews from public, anon, authenticated;
grant select on public.pdf_translate_previews to authenticated;
grant all on public.pdf_translate_previews to service_role;
drop policy if exists "pdf_translate_previews_own_read" on public.pdf_translate_previews;
create policy "pdf_translate_previews_own_read" on public.pdf_translate_previews
for select to authenticated using (auth.uid() = user_id);

create or replace function public.claim_pdf_translate_preview(p_user_id uuid)
returns integer language plpgsql security definer set search_path = public, auth
as $$
declare
  v_count integer;
begin
  if p_user_id is null or not exists (
    select 1 from auth.users where id = p_user_id and email_confirmed_at is not null
  ) then raise exception 'confirmed user required'; end if;
  perform pg_advisory_xact_lock(hashtext('applykit:translate-preview'), hashtext(p_user_id::text));
  select count(*) into v_count from public.pdf_translate_previews
  where user_id = p_user_id and created_at >= now() - interval '1 hour';
  if v_count >= 5 then raise exception 'preview rate limit reached'; end if;
  insert into public.pdf_translate_previews (user_id) values (p_user_id);
  return 5 - v_count - 1;
end;
$$;
revoke all on function public.claim_pdf_translate_preview(uuid) from public, anon, authenticated;
grant execute on function public.claim_pdf_translate_preview(uuid) to service_role;

create table if not exists public.seller_experiments (
  user_id uuid primary key references auth.users(id) on delete cascade,
  variants jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.seller_experiments enable row level security;
revoke all on public.seller_experiments from public, anon, authenticated;
grant select on public.seller_experiments to authenticated;
grant all on public.seller_experiments to service_role;
drop policy if exists "seller_experiments_own_read" on public.seller_experiments;
create policy "seller_experiments_own_read" on public.seller_experiments
for select to authenticated using (auth.uid() = user_id);

create table if not exists public.student_decks (
  user_id uuid primary key references auth.users(id) on delete cascade,
  deck jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.student_decks enable row level security;
revoke all on public.student_decks from public, anon, authenticated;
grant select on public.student_decks to authenticated;
grant all on public.student_decks to service_role;
drop policy if exists "student_decks_own_read" on public.student_decks;
create policy "student_decks_own_read" on public.student_decks
for select to authenticated using (auth.uid() = user_id);

create table if not exists public.student_notes (
  user_id uuid primary key references auth.users(id) on delete cascade,
  notes jsonb not null,
  exam_date date,
  study_days integer not null default 7 check (study_days between 1 and 365),
  plan jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.student_notes enable row level security;
revoke all on public.student_notes from public, anon, authenticated;
grant select on public.student_notes to authenticated;
grant all on public.student_notes to service_role;
drop policy if exists "student_notes_own_read" on public.student_notes;
create policy "student_notes_own_read" on public.student_notes
for select to authenticated using (auth.uid() = user_id);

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
insert into public.provider_unit_controls (unit) values
  ('plagiarism-report'), ('ai-essay'), ('advanced-grammar'), ('ai-summary'),
  ('ai-flashcards'), ('ai-practice-test'), ('paraphraser'), ('translate-pdf')
on conflict (unit) do nothing;
alter table public.provider_unit_controls enable row level security;
revoke all on public.provider_unit_controls from public, anon, authenticated;
grant select on public.provider_unit_controls to authenticated;
grant all on public.provider_unit_controls to service_role;
drop policy if exists "provider_unit_controls_read" on public.provider_unit_controls;
create policy "provider_unit_controls_read" on public.provider_unit_controls
for select to authenticated using (public.is_owner());

create table if not exists public.provider_unit_usage (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  download_id uuid not null unique references public.downloads(id) on delete cascade,
  unit text not null,
  idempotency_key text not null unique,
  input_count integer not null check (input_count > 0),
  estimated_cost_usd numeric not null check (estimated_cost_usd >= 0),
  actual_cost_usd numeric check (actual_cost_usd is null or actual_cost_usd >= 0),
  status text not null default 'reserved' check (status in ('reserved', 'completed', 'released', 'review')),
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
create index if not exists provider_unit_usage_month_idx
  on public.provider_unit_usage(unit, created_at desc);
alter table public.provider_unit_usage enable row level security;
revoke all on public.provider_unit_usage from public, anon, authenticated;
grant all on public.provider_unit_usage to service_role;

-- Translate batches bind each provider call to a non-overlapping source range.
-- Only a content hash and translated output are stored temporarily; source text
-- is never written to Supabase. Completion/release removes these rows.
create table if not exists public.translate_batches (
  id uuid primary key default gen_random_uuid(),
  download_id uuid not null references public.downloads(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  start_page integer not null check (start_page > 0),
  page_count integer not null check (page_count between 1 and 50),
  input_count integer not null check (input_count > 0),
  content_hash text not null check (content_hash ~ '^[a-f0-9]{64}$'),
  translated_pages jsonb,
  status text not null default 'reserved' check (status in ('reserved', 'completed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (download_id, start_page)
);
create index if not exists translate_batches_download_idx
  on public.translate_batches(download_id, start_page);
alter table public.translate_batches enable row level security;
revoke all on public.translate_batches from public, anon, authenticated;
grant all on public.translate_batches to service_role;

-- Owner-only activation is separate from the four approved checkout products.
-- A positive budget and an explicit cost-spike evidence record are mandatory;
-- Translate additionally requires a reviewed layout sample.
create or replace function public.set_provider_unit_control(
  p_unit text,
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
  if p_unit not in ('plagiarism-report', 'ai-essay', 'advanced-grammar', 'ai-summary', 'ai-flashcards', 'ai-practice-test', 'paraphraser', 'translate-pdf') then
    raise exception 'unknown provider unit';
  end if;
  if p_status not in ('locked', 'active', 'inactive') or p_spike_status not in ('pending', 'passed', 'failed') then
    raise exception 'invalid provider control state';
  end if;
  if p_measured_cost_usd is not null and (p_measured_cost_usd < 0 or p_measured_cost_usd > 0.75) then
    raise exception 'measured provider cost must be between 0 and 0.75 USD';
  end if;
  if p_monthly_budget_usd is null or p_monthly_budget_usd < 0 then raise exception 'a non-negative monthly budget is required'; end if;
  if p_status = 'active' then
    if p_spike_status <> 'passed' or p_measured_cost_usd is null or p_monthly_budget_usd <= 0
      or coalesce(v_evidence->>'cost_spike_passed', 'false') <> 'true' then
      raise exception 'active provider unit requires a passed spike, measured cost, positive budget, and evidence';
    end if;
    if p_unit = 'translate-pdf' and coalesce(v_evidence->>'layout_sample_reviewed', 'false') <> 'true' then
      raise exception 'Translate activation requires a reviewed layout sample';
    end if;
    v_expected := case when p_unit = 'translate-pdf' then 2 when p_measured_cost_usd <= 0.35 then 1 else 2 end;
    if p_credit_cost is distinct from v_expected then raise exception 'credit tariff does not match measured-cost margin'; end if;
  else
    v_expected := null;
  end if;
  update public.provider_unit_controls set
    status = p_status, spike_status = p_spike_status,
    measured_cost_usd = p_measured_cost_usd,
    credit_cost = case when p_status = 'active' then v_expected else null end,
    evidence = v_evidence, monthly_budget_usd = p_monthly_budget_usd,
    updated_by = auth.uid(), updated_at = now()
  where unit = p_unit;
  update public.download_tool_scopes set
    available = (p_status = 'active'),
    credit_cost = case when p_status = 'active' then v_expected
      when p_unit = 'translate-pdf' then 2 else 1 end
  where tool = p_unit;
  update public.access_tool_catalog set available = (p_status = 'active') where tool = p_unit;
  return jsonb_build_object('unit', p_unit, 'status', p_status, 'creditCost', v_expected);
end;
$$;
revoke all on function public.set_provider_unit_control(text, text, text, numeric, integer, jsonb, numeric) from public, anon, authenticated;
grant execute on function public.set_provider_unit_control(text, text, text, numeric, integer, jsonb, numeric) to authenticated, service_role;

create or replace function public.assert_provider_unit_active(p_unit text)
returns void language plpgsql security definer set search_path = public, auth
as $$
declare
  v_control public.provider_unit_controls%rowtype;
  v_scope public.download_tool_scopes%rowtype;
  v_expected integer;
begin
  select * into v_control from public.provider_unit_controls where unit = p_unit;
  select * into v_scope from public.download_tool_scopes where tool = p_unit;
  if v_control.unit is null or v_scope.tool is null or v_control.status <> 'active' or v_control.spike_status <> 'passed'
    or v_control.measured_cost_usd is null or v_control.monthly_budget_usd <= 0
    or not v_scope.available or coalesce(v_control.evidence->>'cost_spike_passed', 'false') <> 'true' then
    raise exception 'provider unit is locked or inactive';
  end if;
  if p_unit = 'translate-pdf' and coalesce(v_control.evidence->>'layout_sample_reviewed', 'false') <> 'true' then
    raise exception 'Translate layout sample has not been reviewed';
  end if;
  v_expected := case when p_unit = 'translate-pdf' then 2 when v_control.measured_cost_usd <= 0.35 then 1 else 2 end;
  if v_control.credit_cost is distinct from v_expected or v_scope.credit_cost is distinct from v_expected then
    raise exception 'provider credit tariff does not match measured-cost margin';
  end if;
end;
$$;
revoke all on function public.assert_provider_unit_active(text) from public, anon, authenticated;
grant execute on function public.assert_provider_unit_active(text) to service_role;

-- Claim budget and a provider usage row in the same transaction as the download
-- reservation check. The caller must already own a reserved download for this
-- exact unit and input count. Estimated cost is derived from the database tariff,
-- never from a browser-supplied amount.
create or replace function public.claim_provider_unit_usage(
  p_user_id uuid,
  p_download_id uuid,
  p_unit text,
  p_idempotency_key text,
  p_input_count integer
) returns uuid language plpgsql security definer set search_path = public, auth
as $$
declare
  v_download public.downloads%rowtype;
  v_control public.provider_unit_controls%rowtype;
  v_scope public.download_tool_scopes%rowtype;
  v_existing public.provider_unit_usage%rowtype;
  v_estimated numeric;
  v_spent numeric;
  v_usage_id uuid;
begin
  if p_user_id is null or p_download_id is null or p_idempotency_key !~ '^[A-Za-z0-9:_-]{8,200}$' then
    raise exception 'valid provider reservation and idempotency key required';
  end if;
  if p_input_count is null or p_input_count < 1 then raise exception 'invalid provider input count'; end if;
  perform public.assert_provider_unit_active(p_unit);
  select * into v_download from public.downloads where id = p_download_id and user_id = p_user_id for update;
  if not found or v_download.tool <> p_unit or v_download.status <> 'reserved' or v_download.page_count is distinct from p_input_count then
    raise exception 'provider download reservation not found or changed';
  end if;
  select * into v_control from public.provider_unit_controls where unit = p_unit for update;
  select * into v_scope from public.download_tool_scopes where tool = p_unit;
  select * into v_existing from public.provider_unit_usage where download_id = p_download_id;
  if found then
    if v_existing.user_id <> p_user_id or v_existing.unit <> p_unit or v_existing.status = 'released' then
      raise exception 'provider usage reservation belongs to a different export';
    end if;
    return v_existing.id;
  end if;
  if exists (select 1 from public.provider_unit_usage where idempotency_key = p_idempotency_key) then
    raise exception 'provider idempotency key belongs to another export';
  end if;
  v_estimated := v_control.measured_cost_usd * ceil(p_input_count::numeric / v_scope.page_block_size);
  select coalesce(sum(estimated_cost_usd), 0) into v_spent
  from public.provider_unit_usage
  where unit = p_unit and status in ('reserved', 'completed', 'review')
    and created_at >= date_trunc('month', now());
  if v_spent + v_estimated > v_control.monthly_budget_usd then
    raise exception 'monthly AI budget reached';
  end if;
  insert into public.provider_unit_usage (
    user_id, download_id, unit, idempotency_key, input_count, estimated_cost_usd
  ) values (p_user_id, p_download_id, p_unit, p_idempotency_key, p_input_count, v_estimated)
  returning id into v_usage_id;
  return v_usage_id;
end;
$$;
revoke all on function public.claim_provider_unit_usage(uuid, uuid, text, text, integer) from public, anon, authenticated;
grant execute on function public.claim_provider_unit_usage(uuid, uuid, text, text, integer) to service_role;

-- Claim one Translate source range together with the whole-export usage claim.
-- The download row lock serializes batches for one export; the provider control
-- lock in claim_provider_unit_usage serializes budget claims across exports.
create or replace function public.claim_translate_batch(
  p_user_id uuid,
  p_download_id uuid,
  p_start_page integer,
  p_page_count integer,
  p_input_count integer,
  p_content_hash text
) returns jsonb language plpgsql security definer set search_path = public, auth
as $$
declare
  v_download public.downloads%rowtype;
  v_usage public.provider_unit_usage%rowtype;
  v_batch public.translate_batches%rowtype;
  v_usage_id uuid;
  v_batch_id uuid;
begin
  if p_user_id is null or p_download_id is null then raise exception 'valid provider reservation required'; end if;
  if p_start_page is null or p_start_page < 1 or p_page_count is null or p_page_count < 1 or p_page_count > 50
    or p_input_count is null or p_input_count < 1 then
    raise exception 'invalid Translate batch bounds';
  end if;
  if p_content_hash is null or p_content_hash !~ '^[a-f0-9]{64}$' then raise exception 'invalid Translate batch fingerprint'; end if;
  if (p_start_page::bigint + p_page_count::bigint - 1) > p_input_count::bigint then
    raise exception 'Translate batch exceeds the source document';
  end if;
  perform public.assert_provider_unit_active('translate-pdf');
  select * into v_download from public.downloads
  where id = p_download_id and user_id = p_user_id for update;
  if not found or v_download.tool is distinct from 'translate-pdf'
    or v_download.status is distinct from 'reserved'
    or v_download.page_count is distinct from p_input_count
    or v_download.input_kind is distinct from 'pages' then
    raise exception 'provider download reservation not found or changed';
  end if;
  v_usage_id := public.claim_provider_unit_usage(
    p_user_id, p_download_id, 'translate-pdf', p_download_id::text, p_input_count
  );
  select * into v_usage from public.provider_unit_usage where id = v_usage_id for update;
  if v_usage.id is null or v_usage.status is null or v_usage.status not in ('reserved', 'review') then
    raise exception 'provider usage reservation is no longer active';
  end if;

  select * into v_batch from public.translate_batches
  where download_id = p_download_id and start_page = p_start_page for update;
  if found then
    if v_batch.user_id is distinct from p_user_id
      or v_batch.page_count is distinct from p_page_count
      or v_batch.input_count is distinct from p_input_count
      or v_batch.content_hash is distinct from p_content_hash then
      raise exception 'translate batch payload changed';
    end if;
    if v_batch.status = 'completed' and jsonb_typeof(v_batch.translated_pages) = 'array' then
      return jsonb_build_object(
        'cached', true, 'pages', v_batch.translated_pages,
        'batchId', v_batch.id, 'usageId', v_usage_id
      );
    end if;
    raise exception 'translate batch is already in progress';
  end if;

  -- Overlapping ranges would let one paid document trigger extra provider work.
  if exists (
    select 1 from public.translate_batches as existing
    where existing.download_id = p_download_id
      and existing.start_page::bigint < (p_start_page::bigint + p_page_count::bigint)
      and p_start_page::bigint < (existing.start_page::bigint + existing.page_count::bigint)
  ) then
    raise exception 'translate batches overlap';
  end if;

  insert into public.translate_batches (
    download_id, user_id, start_page, page_count, input_count, content_hash
  ) values (
    p_download_id, p_user_id, p_start_page, p_page_count, p_input_count, p_content_hash
  ) returning id into v_batch_id;
  return jsonb_build_object('cached', false, 'batchId', v_batch_id, 'usageId', v_usage_id);
end;
$$;
revoke all on function public.claim_translate_batch(uuid, uuid, integer, integer, integer, text) from public, anon, authenticated;
grant execute on function public.claim_translate_batch(uuid, uuid, integer, integer, integer, text) to service_role;

create or replace function public.complete_translate_batch(
  p_batch_id uuid,
  p_user_id uuid,
  p_translated_pages jsonb
) returns boolean language plpgsql security definer set search_path = public, auth
as $$
declare
  v_batch public.translate_batches%rowtype;
begin
  if p_batch_id is null or p_user_id is null then raise exception 'valid Translate batch required'; end if;
  if p_translated_pages is null or jsonb_typeof(p_translated_pages) <> 'array' then
    raise exception 'translated pages must be an array';
  end if;
  select * into v_batch from public.translate_batches
  where id = p_batch_id and user_id = p_user_id for update;
  if not found or v_batch.status is distinct from 'reserved' then
    raise exception 'Translate batch is not reserved';
  end if;
  if jsonb_array_length(p_translated_pages) <> v_batch.page_count then
    raise exception 'translated page count does not match the batch';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_translated_pages) as item(value)
    where jsonb_typeof(item.value) <> 'string'
  ) then
    raise exception 'translated pages must contain only text';
  end if;
  update public.translate_batches
  set translated_pages = p_translated_pages, status = 'completed', updated_at = now()
  where id = v_batch.id;
  return true;
end;
$$;
revoke all on function public.complete_translate_batch(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.complete_translate_batch(uuid, uuid, jsonb) to service_role;

create or replace function public.record_provider_unit_cost(
  p_download_id uuid, p_user_id uuid, p_actual_cost_usd numeric
) returns boolean language plpgsql security definer set search_path = public, auth
as $$
begin
  if p_actual_cost_usd is null or p_actual_cost_usd < 0 then raise exception 'actual provider cost must be non-negative'; end if;
  update public.provider_unit_usage
  set actual_cost_usd = p_actual_cost_usd,
      status = case when p_actual_cost_usd > estimated_cost_usd then 'review' else status end
  where download_id = p_download_id and user_id = p_user_id and status in ('reserved', 'review');
  return found;
end;
$$;
revoke all on function public.record_provider_unit_cost(uuid, uuid, numeric) from public, anon, authenticated;
grant execute on function public.record_provider_unit_cost(uuid, uuid, numeric) to service_role;

create or replace function public.complete_provider_unit_usage(p_download_id uuid, p_user_id uuid)
returns boolean language plpgsql security definer set search_path = public, auth
as $$
declare
  v_found boolean;
begin
  update public.provider_unit_usage
  set status = case when status = 'review' then 'review' else 'completed' end,
      completed_at = now()
  where download_id = p_download_id and user_id = p_user_id and status in ('reserved', 'review');
  v_found := found;
  if v_found then
    delete from public.translate_batches where download_id = p_download_id and user_id = p_user_id;
  end if;
  return v_found;
end;
$$;
revoke all on function public.complete_provider_unit_usage(uuid, uuid) from public, anon, authenticated;
grant execute on function public.complete_provider_unit_usage(uuid, uuid) to service_role;

create or replace function public.release_provider_unit_usage(p_download_id uuid, p_user_id uuid)
returns boolean language plpgsql security definer set search_path = public, auth
as $$
declare
  v_found boolean;
begin
  update public.provider_unit_usage set status = 'released'
  where download_id = p_download_id and user_id = p_user_id and status in ('reserved', 'review');
  v_found := found;
  if v_found then
    delete from public.translate_batches where download_id = p_download_id and user_id = p_user_id;
  end if;
  return v_found;
end;
$$;
revoke all on function public.release_provider_unit_usage(uuid, uuid) from public, anon, authenticated;
grant execute on function public.release_provider_unit_usage(uuid, uuid) to service_role;
