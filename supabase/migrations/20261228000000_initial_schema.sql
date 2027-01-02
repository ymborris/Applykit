-- ApplyKit schema migration for the separate ApplyKit Supabase project.
-- Approved for the ApplyKit project created in the founder's existing organization.
-- Do not run this migration against MarketLift or any other project.

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  profile jsonb not null default '{}'::jsonb,
  consent_timestamp timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.countries (
  code text primary key check (char_length(code) = 2),
  name text not null,
  catalog_status text not null default 'requirements_being_verified'
);

create table if not exists public.photo_specs (
  slug text primary key,
  country_code text not null references public.countries(code),
  category text not null,
  category_label text not null,
  document_channel text not null,
  verification_status text not null default 'draft' check (verification_status in ('draft', 'verified', 'conflict', 'retired')),
  launch_enabled boolean not null default false,
  requirements jsonb not null default '{}'::jsonb,
  official_source_url text not null,
  source_title text,
  source_modified_date date,
  last_verified_date date not null,
  conflicts jsonb not null default '[]'::jsonb,
  disclaimer text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.photo_spec_sources (
  id uuid primary key default gen_random_uuid(),
  spec_id text not null references public.photo_specs(slug) on delete cascade,
  url text not null,
  source_title text,
  source_modified_date date,
  checked_date date not null,
  excerpt text,
  observation jsonb not null default '{}'::jsonb,
  conflict_notes text,
  created_at timestamptz not null default now()
);

create table if not exists public.credit_balances (
  user_id uuid primary key references auth.users(id) on delete cascade,
  current_balance integer not null default 0 check (current_balance >= 0),
  updated_at timestamptz not null default now()
);

create table if not exists public.credit_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  delta integer not null check (delta <> 0),
  resulting_balance integer not null check (resulting_balance >= 0),
  entry_type text not null,
  reference_type text,
  reference_id text,
  idempotency_key text,
  created_at timestamptz not null default now()
);
create unique index if not exists credit_ledger_idempotency_idx on public.credit_ledger(idempotency_key) where idempotency_key is not null;

create table if not exists public.credit_products (
  sku text primary key,
  credit_quantity integer not null check (credit_quantity > 0),
  price numeric(10, 2) not null check (price >= 0),
  currency text not null,
  active boolean not null default true,
  provider_price_id text,
  created_at timestamptz not null default now()
);

create table if not exists public.purchases (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  provider_customer_id text,
  provider_reference_id text unique,
  sku text references public.credit_products(sku),
  amount numeric(10, 2) not null,
  currency text not null,
  status text not null,
  idempotency_key text unique,
  created_at timestamptz not null default now()
);

create table if not exists public.entitlements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  product_pass_type text not null,
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  status text not null default 'active',
  created_at timestamptz not null default now()
);

create table if not exists public.downloads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  spec_slug text,
  tool text not null,
  preview_or_full text not null check (preview_or_full in ('preview', 'full')),
  credit_entry_id uuid references public.credit_ledger(id),
  created_at timestamptz not null default now()
);

create table if not exists public.credit_snapshots (
  id uuid primary key default gen_random_uuid(),
  period text not null,
  production_deploys integer not null default 0,
  bandwidth_gb numeric(12, 3) not null default 0,
  requests integer not null default 0,
  compute_gb_hours numeric(12, 3) not null default 0,
  notes text,
  entered_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create table if not exists public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'admin',
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table public.countries enable row level security;
alter table public.photo_specs enable row level security;
alter table public.photo_spec_sources enable row level security;
alter table public.credit_balances enable row level security;
alter table public.credit_ledger enable row level security;
alter table public.credit_products enable row level security;
alter table public.purchases enable row level security;
alter table public.entitlements enable row level security;
alter table public.downloads enable row level security;
alter table public.credit_snapshots enable row level security;
alter table public.admins enable row level security;

create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

create policy "profiles_select_own" on public.profiles for select to authenticated using (auth.uid() = id or public.is_admin());
create policy "profiles_insert_own" on public.profiles for insert to authenticated with check (auth.uid() = id);
create policy "profiles_update_own" on public.profiles for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);
create policy "countries_public_read" on public.countries for select to anon, authenticated using (true);
create policy "countries_admin_write" on public.countries for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "photo_specs_launch_read" on public.photo_specs for select to anon, authenticated using ((verification_status = 'verified' and launch_enabled) or public.is_admin());
create policy "photo_specs_admin_write" on public.photo_specs for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "photo_sources_launch_read" on public.photo_spec_sources for select to anon, authenticated using (exists (select 1 from public.photo_specs s where s.slug = spec_id and s.verification_status = 'verified' and s.launch_enabled) or public.is_admin());
create policy "photo_sources_admin_write" on public.photo_spec_sources for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "balances_select_own" on public.credit_balances for select to authenticated using (auth.uid() = user_id or public.is_admin());
create policy "ledger_select_own" on public.credit_ledger for select to authenticated using (auth.uid() = user_id or public.is_admin());
create policy "products_public_read" on public.credit_products for select to anon, authenticated using (active or public.is_admin());
create policy "products_admin_write" on public.credit_products for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "purchases_select_own" on public.purchases for select to authenticated using (auth.uid() = user_id or public.is_admin());
create policy "entitlements_select_own" on public.entitlements for select to authenticated using (auth.uid() = user_id or public.is_admin());
create policy "downloads_select_own" on public.downloads for select to authenticated using (auth.uid() = user_id or public.is_admin());
create policy "snapshots_admin_all" on public.credit_snapshots for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admins_admin_all" on public.admins for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Ledger rows are append-only, including for the service role.
create or replace function public.prevent_credit_ledger_mutation()
returns trigger language plpgsql as $$
begin
  raise exception 'credit_ledger is append-only';
end;
$$;
create trigger credit_ledger_append_only before update or delete on public.credit_ledger for each row execute function public.prevent_credit_ledger_mutation();

-- Trusted balance changes must go through this function from the service role.
-- The browser client has no execute permission and cannot directly mutate balances.
create or replace function public.apply_credit_entry(
  p_user_id uuid,
  p_delta integer,
  p_entry_type text,
  p_reference_type text default null,
  p_reference_id text default null,
  p_idempotency_key text default null
)
returns integer
language plpgsql security definer set search_path = public
as $$
declare
  v_balance integer;
  v_existing integer;
begin
  if p_delta = 0 then
    raise exception 'delta must not be zero';
  end if;
  if p_idempotency_key is not null then
    select resulting_balance into v_existing from public.credit_ledger where idempotency_key = p_idempotency_key;
    if found then
      return v_existing;
    end if;
  end if;
  insert into public.credit_balances(user_id) values (p_user_id) on conflict (user_id) do nothing;
  select current_balance into v_balance from public.credit_balances where user_id = p_user_id for update;
  if v_balance + p_delta < 0 then
    raise exception 'insufficient credit balance';
  end if;
  insert into public.credit_ledger(user_id, delta, resulting_balance, entry_type, reference_type, reference_id, idempotency_key)
  values (p_user_id, p_delta, v_balance + p_delta, p_entry_type, p_reference_type, p_reference_id, p_idempotency_key);
  update public.credit_balances set current_balance = v_balance + p_delta, updated_at = now() where user_id = p_user_id;
  return v_balance + p_delta;
end;
$$;

revoke all on function public.apply_credit_entry(uuid, integer, text, text, text, text) from public, anon, authenticated;
grant execute on function public.apply_credit_entry(uuid, integer, text, text, text, text) to service_role;
grant execute on function public.is_admin() to authenticated, service_role;

-- New auth users get an empty profile; profile JSON remains optional and consented.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  insert into public.profiles(id) values (new.id) on conflict (id) do nothing;
  return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();
