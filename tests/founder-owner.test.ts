import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const migration = readFileSync('supabase/migrations/20261228000003_founder_owner.sql', 'utf8');

describe('founder owner bootstrap safeguards', () => {
  it('keeps the founder email private and requires confirmed email', () => {
    expect(migration).toContain('public.app_settings');
    expect(migration).toContain('enable row level security');
    expect(migration).toContain('new.email_confirmed_at is null');
    expect(migration).toContain('lower(new.email)');
  });

  it('assigns only the real auth user owner role without writing auth.users', () => {
    expect(migration).toContain('security definer');
    expect(migration).toContain('insert into public.admins');
    expect(migration).toContain("values (new.id, 'owner')");
    expect(migration).not.toMatch(/insert\s+into\s+auth\.users/i);
    expect(migration).not.toContain('encrypted_password');
  });

  it('handles both autoconfirm and normal email confirmation', () => {
    expect(migration).toContain('after insert on auth.users');
    expect(migration).toContain('after update of email_confirmed_at, email on auth.users');
  });
});
