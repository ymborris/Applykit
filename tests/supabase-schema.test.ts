import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const initialSchema = readFileSync('supabase/migrations/20261228000000_initial_schema.sql', 'utf8');
const countrySeed = readFileSync('supabase/migrations/20261228000001_seed_countries.sql', 'utf8');
const ownerMigration = readFileSync('supabase/migrations/20261228000002_owner_admin.sql', 'utf8');

describe('ApplyKit Supabase schema safeguards', () => {
  it('keeps public photo reads limited to verified launch-enabled records', () => {
    expect(initialSchema).toContain("verification_status = 'verified' and launch_enabled");
    expect(initialSchema).toContain('alter table public.photo_specs enable row level security');
  });

  it('seeds exactly 249 country rows and excludes XK', () => {
    expect(countrySeed.match(/requirements_being_verified/g)).toHaveLength(249);
    expect(countrySeed).not.toContain("('XK'");
  });

  it('restricts admin-role management to the owner role', () => {
    expect(ownerMigration).toContain("role = 'owner'");
    expect(ownerMigration).toContain('admins_owner_all');
    expect(ownerMigration).toContain('public.is_owner()');
  });

  it('scopes visitor purchase and entitlement reads to the auth user', () => {
    expect(initialSchema).toContain('purchases_select_own');
    expect(initialSchema).toContain('entitlements_select_own');
    expect(initialSchema).toContain('auth.uid() = user_id');
  });
});
