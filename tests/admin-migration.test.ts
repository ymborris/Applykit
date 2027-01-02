import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const migration = readFileSync('supabase/migrations/20261228000007_ai_suggestions_admin.sql', 'utf8');

describe('local AI/admin migration safeguards', () => {
  it('keeps AI health events admin-readable and service-write-only', () => {
    expect(migration).toContain('create table if not exists public.ai_provider_events');
    expect(migration).toContain('alter table public.ai_provider_events enable row level security');
    expect(migration).toContain('for select to authenticated using (public.is_admin())');
    expect(migration).toContain('grant all on table public.ai_provider_events to service_role');
    expect(migration).not.toContain('for insert to authenticated');
  });

  it('adds nullable manual Netlify budget fields without changing old rows', () => {
    for (const column of ['team_pool_credits', 'team_used_credits', 'reset_date', 'applykit_slice_credits', 'applykit_used_credits', 'reserve_credits', 'marketlift_slice_credits']) {
      expect(migration).toContain(`add column if not exists ${column}`);
    }
  });
});
