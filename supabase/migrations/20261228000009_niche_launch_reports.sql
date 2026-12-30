-- ApplyKit-only Niche Finder Launch Reports, atomic unlocks, and account planners.
-- Local corrective migration: apply after 000008 and do not apply to MarketLift
-- or apply remotely without separate approval.

create table if not exists public.niche_launch_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  report_key text not null,
  idempotency_key text not null,
  download_id uuid references public.downloads(id) on delete set null,
  input_json jsonb not null default '{}'::jsonb,
  report jsonb not null,
  authorization_type text not null check (authorization_type in ('credit', 'entitlement')),
  credit_entry_id uuid references public.credit_ledger(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, report_key),
  unique (idempotency_key)
);
alter table public.niche_launch_reports add column if not exists download_id uuid references public.downloads(id) on delete set null;

-- Every request key is bound to one account/report, including retries that find
-- an already-unlocked report. This prevents replay against another account.
create table if not exists public.niche_unlock_receipts (
  idempotency_key text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  report_key text not null,
  report_id uuid not null references public.niche_launch_reports(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.niche_planner_progress (
  user_id uuid not null references auth.users(id) on delete cascade,
  report_id uuid not null references public.niche_launch_reports(id) on delete cascade,
  niche_id text not null,
  planner jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, report_id, niche_id)
);

create table if not exists public.niche_custom_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  report_key text not null,
  keyword text not null,
  constraints jsonb not null,
  request text not null,
  idempotency_key text,
  created_at timestamptz not null default now()
);
create index if not exists niche_custom_requests_user_date_idx
  on public.niche_custom_requests(user_id, created_at desc);
create index if not exists niche_custom_requests_report_idx
  on public.niche_custom_requests(user_id, report_key);
create unique index if not exists niche_custom_requests_idempotency_idx
  on public.niche_custom_requests(user_id, idempotency_key) where idempotency_key is not null;

alter table public.niche_launch_reports enable row level security;
alter table public.niche_unlock_receipts enable row level security;
alter table public.niche_planner_progress enable row level security;
alter table public.niche_custom_requests enable row level security;
revoke all on table public.niche_launch_reports from public, anon, authenticated;
revoke all on table public.niche_unlock_receipts from public, anon, authenticated;
revoke all on table public.niche_planner_progress from public, anon, authenticated;
revoke all on table public.niche_custom_requests from public, anon, authenticated;
grant all on table public.niche_launch_reports to service_role;
grant all on table public.niche_unlock_receipts to service_role;
grant all on table public.niche_planner_progress to service_role;
grant all on table public.niche_custom_requests to service_role;

create or replace function public.unlock_niche_launch_reports(
  p_user_id uuid,
  p_report_key text,
  p_idempotency_key text,
  p_input jsonb,
  p_report jsonb,
  p_custom_request_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_receipt public.niche_unlock_receipts%rowtype;
  v_report public.niche_launch_reports%rowtype;
  v_download public.downloads%rowtype;
  v_authorization jsonb;
  v_download_id uuid;
  v_report_id uuid;
  v_balance integer;
  v_authorization_type text;
  v_credit_entry_id uuid;
  v_credit_cost integer := 0;
  v_status text;
begin
  if p_user_id is null then raise exception 'user is required'; end if;
  if p_report_key is null or p_report_key !~ '^[a-f0-9]{32,64}$' then
    raise exception 'a valid report key is required';
  end if;
  if p_idempotency_key is null or p_idempotency_key !~ '^[A-Za-z0-9:_-]{8,200}$' then
    raise exception 'a valid idempotency key is required';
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

  -- Lock both the request key and the account/report key. Concurrent retries
  -- serialize before either the reservation, charge, or report insert.
  perform pg_advisory_xact_lock(hashtext('applykit:niche-unlock-key'), hashtext(p_idempotency_key));
  perform pg_advisory_xact_lock(hashtext('applykit:niche-unlock-report'), hashtext(p_user_id::text || ':' || p_report_key));

  select * into v_receipt from public.niche_unlock_receipts where idempotency_key = p_idempotency_key;
  if found then
    if v_receipt.user_id is distinct from p_user_id or v_receipt.report_key is distinct from p_report_key then
      raise exception 'idempotency key belongs to another Launch Report';
    end if;
    select * into v_report from public.niche_launch_reports
      where id = v_receipt.report_id and user_id = p_user_id;
    if not found then raise exception 'Launch Report not found'; end if;
    select current_balance into v_balance from public.credit_balances where user_id = p_user_id;
    return jsonb_build_object(
      'report', v_report.report, 'reportKey', p_report_key,
      'authorizationType', v_report.authorization_type, 'balance', coalesce(v_balance, 0),
      'alreadyUnlocked', true, 'creditCost', 0, 'cached', true,
      'downloadId', v_report.download_id, 'status', 'consumed'
    );
  end if;

  -- A new key for an existing report is also a no-charge idempotent replay.
  select * into v_report from public.niche_launch_reports
    where user_id = p_user_id and report_key = p_report_key;
  if found then
    if exists (select 1 from public.niche_launch_reports where idempotency_key = p_idempotency_key) then
      raise exception 'idempotency key belongs to another Launch Report';
    end if;
    insert into public.niche_unlock_receipts (idempotency_key, user_id, report_key, report_id)
    values (p_idempotency_key, p_user_id, p_report_key, v_report.id);
    select current_balance into v_balance from public.credit_balances where user_id = p_user_id;
    return jsonb_build_object(
      'report', v_report.report, 'reportKey', p_report_key,
      'authorizationType', v_report.authorization_type, 'balance', coalesce(v_balance, 0),
      'alreadyUnlocked', true, 'creditCost', 0, 'cached', true,
      'downloadId', v_report.download_id, 'status', 'consumed'
    );
  end if;

  -- A custom brief is valid only on the authorized fallback path. This
  -- database invariant also protects callers that bypass the API route.
  if coalesce(p_report->>'fallback', 'false') = 'false'
    and (p_report->>'customRequest' is not null or p_custom_request_id is not null) then
    raise exception 'custom niche request authorization is required for a fallback';
  end if;

  -- A fallback is not a browser-selectable way around the custom-request rate
  -- limit. The exact server-recorded request must belong to this account/report.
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

  -- Reuse the existing scoped reservation/ledger implementation. This keeps
  -- Seller Pro as the only pass that can cover niche reports and makes the
  -- reservation, credit entry, report row, and receipt one transaction.
  v_authorization := public.reserve_download_v2(
    p_user_id, 'niche-report', null, p_idempotency_key, 1, null
  );
  v_download_id := (v_authorization->>'downloadId')::uuid;
  v_status := v_authorization->>'status';
  if v_download_id is null or v_status not in ('reserved', 'consumed') then
    raise exception 'download reservation could not be reused for this Launch Report';
  end if;
  select * into v_download from public.downloads
    where id = v_download_id and user_id = p_user_id and tool = 'niche-report' for update;
  if not found then raise exception 'download reservation could not be verified'; end if;

  v_report_id := gen_random_uuid();
  v_authorization_type := v_download.authorization_type;
  v_credit_entry_id := v_download.credit_entry_id;
  v_balance := coalesce((v_authorization->>'balance')::integer, 0);
  v_credit_cost := case
    when v_authorization_type = 'credit' then coalesce((v_authorization->>'creditCost')::integer, 1)
    else 0
  end;
  if v_authorization_type = 'credit' and v_credit_entry_id is null then
    raise exception 'download credit entry is missing';
  end if;

  insert into public.niche_launch_reports (
    id, user_id, report_key, idempotency_key, download_id, input_json, report,
    authorization_type, credit_entry_id
  ) values (
    v_report_id, p_user_id, p_report_key, p_idempotency_key, v_download_id, p_input, p_report,
    v_authorization_type, v_credit_entry_id
  );
  insert into public.niche_unlock_receipts (idempotency_key, user_id, report_key, report_id)
  values (p_idempotency_key, p_user_id, p_report_key, v_report_id);

  -- A reservation becomes consumed only after the full report is stored. A
  -- consumed legacy reservation is already terminal and remains reusable.
  if not public.complete_download(v_download_id, p_user_id) then
    raise exception 'download reservation could not be completed';
  end if;

  return jsonb_build_object(
    'report', p_report, 'reportKey', p_report_key,
    'authorizationType', v_authorization_type, 'balance', coalesce(v_balance, 0),
    'alreadyUnlocked', false, 'creditCost', v_credit_cost, 'cached', v_status = 'consumed',
    'downloadId', v_download_id, 'status', 'consumed',
    'entitlementId', v_authorization->>'entitlementId'
  );
end;
$$;

create or replace function public.get_niche_launch_report(p_user_id uuid, p_report_key text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_report public.niche_launch_reports%rowtype;
  v_planners jsonb;
begin
  if p_user_id is null then raise exception 'user is required'; end if;
  select * into v_report from public.niche_launch_reports
    where user_id = p_user_id and report_key = p_report_key;
  if not found then raise exception 'launch report is locked'; end if;
  select coalesce(
    jsonb_agg(
      jsonb_build_object('nicheId', progress.niche_id, 'planner', progress.planner, 'updatedAt', progress.updated_at)
      order by progress.niche_id
    ), '[]'::jsonb
  ) into v_planners
  from public.niche_planner_progress as progress
  where progress.user_id = p_user_id and progress.report_id = v_report.id;
  return jsonb_build_object('report', v_report.report, 'planners', v_planners, 'reportKey', p_report_key);
end;
$$;

create or replace function public.save_niche_planner(
  p_user_id uuid,
  p_report_key text,
  p_niche_id text,
  p_planner jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_report public.niche_launch_reports%rowtype;
  v_updated timestamptz := now();
begin
  if p_user_id is null then raise exception 'user is required'; end if;
  if p_planner is null or jsonb_typeof(p_planner) <> 'object' or length(p_planner::text) > 100000 then
    raise exception 'invalid planner progress';
  end if;
  select * into v_report from public.niche_launch_reports
    where user_id = p_user_id and report_key = p_report_key for update;
  if not found then raise exception 'launch report is locked'; end if;
  if not exists (
    select 1 from jsonb_array_elements(v_report.report->'niches') as niche
    where niche.value->>'id' = p_niche_id
  ) then
    raise exception 'planner niche is not part of this Launch Report';
  end if;
  insert into public.niche_planner_progress (user_id, report_id, niche_id, planner, updated_at)
  values (p_user_id, v_report.id, p_niche_id, p_planner, v_updated)
  on conflict (user_id, report_id, niche_id) do update
    set planner = excluded.planner, updated_at = excluded.updated_at;
  update public.niche_launch_reports set updated_at = v_updated where id = v_report.id;
  return jsonb_build_object('nicheId', p_niche_id, 'planner', p_planner, 'updatedAt', v_updated);
end;
$$;

create or replace function public.create_niche_custom_request(
  p_user_id uuid,
  p_keyword text,
  p_constraints jsonb,
  p_request text,
  p_report_key text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
  v_id uuid;
  v_created timestamptz;
  v_existing public.niche_custom_requests%rowtype;
begin
  if p_user_id is null then raise exception 'user is required'; end if;
  if p_keyword is null or btrim(p_keyword) = '' or length(p_keyword) > 80 then
    raise exception 'invalid custom niche keyword';
  end if;
  if p_constraints is null or jsonb_typeof(p_constraints) <> 'object' then
    raise exception 'valid custom niche constraints are required';
  end if;
  if p_request is null or btrim(p_request) = '' or length(p_request) > 1000 then
    raise exception 'invalid custom niche request';
  end if;
  if p_report_key is null or p_report_key !~ '^[a-f0-9]{32,64}$' then
    raise exception 'a valid custom report key is required';
  end if;
  if p_idempotency_key is not null then
    if p_idempotency_key !~ '^[A-Za-z0-9:_-]{8,200}$' then
      raise exception 'a valid idempotency key is required';
    end if;
    perform pg_advisory_xact_lock(hashtext('applykit:niche-custom-key'), hashtext(p_idempotency_key));
    select * into v_existing from public.niche_custom_requests
      where user_id = p_user_id and idempotency_key = p_idempotency_key;
    if found then
      if v_existing.report_key is distinct from p_report_key
        or v_existing.request is distinct from p_request
        or v_existing.constraints is distinct from p_constraints then
        raise exception 'idempotency key belongs to a different custom niche request';
      end if;
      select count(*) into v_count from public.niche_custom_requests
        where user_id = p_user_id and created_at > now() - interval '1 hour';
      return jsonb_build_object(
        'id', v_existing.id, 'createdAt', v_existing.created_at,
        'rateRemaining', greatest(0, 5 - v_count), 'alreadyCreated', true
      );
    end if;
  end if;

  perform pg_advisory_xact_lock(hashtext('applykit:niche-custom'), hashtext(p_user_id::text));
  select count(*) into v_count from public.niche_custom_requests
    where user_id = p_user_id and created_at > now() - interval '1 hour';
  if v_count >= 5 then
    raise exception 'custom niche request rate limit reached; try again later';
  end if;
  insert into public.niche_custom_requests (user_id, report_key, keyword, constraints, request, idempotency_key)
  values (p_user_id, p_report_key, p_keyword, p_constraints, p_request, p_idempotency_key)
  returning id, created_at into v_id, v_created;
  return jsonb_build_object('id', v_id, 'createdAt', v_created, 'rateRemaining', 5 - v_count - 1, 'alreadyCreated', false);
end;
$$;

revoke all on function public.unlock_niche_launch_reports(uuid, text, text, jsonb, jsonb, uuid) from public, anon, authenticated;
revoke all on function public.get_niche_launch_report(uuid, text) from public, anon, authenticated;
revoke all on function public.save_niche_planner(uuid, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.create_niche_custom_request(uuid, text, jsonb, text, text, text) from public, anon, authenticated;
grant execute on function public.unlock_niche_launch_reports(uuid, text, text, jsonb, jsonb, uuid) to service_role;
grant execute on function public.get_niche_launch_report(uuid, text) to service_role;
grant execute on function public.save_niche_planner(uuid, text, text, jsonb) to service_role;
grant execute on function public.create_niche_custom_request(uuid, text, jsonb, text, text, text) to service_role;
