-- ApplyKit local AI suggestion/admin dashboard migration.
-- This file is intentionally local-only in the current work session. Apply it
-- to ApplyKit only after separate remote-migration approval; never run it on
-- MarketLift. It stores safe provider health metadata, never AI prompts or
-- uploaded document contents.

create table if not exists public.ai_provider_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null check (provider in ('openai', 'gemini', 'grok', 'system')),
  event_type text not null check (event_type in ('quota', 'error', 'fallback', 'unavailable')),
  message text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists ai_provider_events_created_idx
  on public.ai_provider_events(created_at desc);

alter table public.ai_provider_events enable row level security;
revoke all on table public.ai_provider_events from anon, authenticated;
grant select on table public.ai_provider_events to authenticated;
grant all on table public.ai_provider_events to service_role;
drop policy if exists "ai_provider_events_admin_read" on public.ai_provider_events;
create policy "ai_provider_events_admin_read" on public.ai_provider_events
for select to authenticated using (public.is_admin());

-- Optional manual Netlify budget fields. Existing snapshots remain valid with
-- NULL values, which the admin UI displays as unknown rather than zero.
alter table public.credit_snapshots add column if not exists team_pool_credits integer;
alter table public.credit_snapshots add column if not exists team_used_credits integer;
alter table public.credit_snapshots add column if not exists reset_date date;
alter table public.credit_snapshots add column if not exists applykit_slice_credits integer;
alter table public.credit_snapshots add column if not exists applykit_used_credits integer;
alter table public.credit_snapshots add column if not exists reserve_credits integer;
alter table public.credit_snapshots add column if not exists marketlift_slice_credits integer;
