import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const migration = readFileSync('supabase/migrations/20261228000012_admin_operations_and_v2.sql', 'utf8');
const operations = readFileSync('components/admin-operations.tsx', 'utf8');
const adminPanel = readFileSync('components/admin-panel.tsx', 'utf8');
const auth = readFileSync('components/supabase-auth.tsx', 'utf8');
const checkout = readFileSync('app/api/payments/checkout/route.ts', 'utf8');
const products = readFileSync('app/api/payments/products/route.ts', 'utf8');

describe('owner operations and email access migration', () => {
  it('requires a confirmed existing owner and has no browser role/grant write policies', () => {
    expect(migration).toContain('create or replace function public.assert_admin_owner()');
    expect(migration).toContain('email_confirmed_at is not null');
    expect(migration).toContain('public.is_owner()');
    expect(migration).toContain('for select to authenticated using (public.is_owner())');
    expect(migration).not.toContain('for insert to authenticated');
    expect(migration).not.toContain('for update to authenticated');
    expect(migration).not.toContain('insert into public.admins');
  });

  it('keeps Student and General sellable-pending-approval and only anchors other products', () => {
    expect(migration).toContain("'student_pass_90d', 0, 14.99, 'USD', false");
    expect(migration).toContain("'all_access_pass_90d', 0, 24.99, 'USD', false");
    expect(migration).toContain("pass_type = 'student-pass'");
    expect(migration).toContain("catalog_status = 'draft'");
    expect(migration).toContain("p_sku not in (");
    expect(migration).toContain("'student_pass_90d', 'all_access_pass_90d'");
  });

  it('uses explicit v2 pass allowlists and owner-created email entitlements', () => {
    expect(migration).toContain("then array['job-search-pass', 'general-pass']");
    expect(migration).toContain("then array['seller-pro', 'general-pass']");
    expect(migration).toContain("then array['student-pass', 'general-pass']");
    expect(migration).toContain("else '{}'::text[]");
    expect(migration).toContain("'email-access-unlimited'");
    expect(migration).toContain("'email-access:' || p_tool");
    expect(migration).toContain('admin_access_grant_id');
    expect(migration).toContain('create or replace function public.reserve_download_v2(');
    expect(migration).toContain('create or replace function public.quote_niche_launch_reports(');
    expect(migration).toContain('drop policy if exists "products_admin_write"');
    expect(migration).toContain('revoke insert, update, delete on public.credit_products');
  });

  it('provides owner controls and an email grant form without role self-assignment', () => {
    for (const text of ['Front-end payments', 'Credit purchases', 'Netlify credit', 'Email-based access manager', 'Unlimited access to all tools', 'Specific tool access', 'Lifetime access', 'grant_user_access', 'set_platform_controls', 'set_credit_catalog_enabled', 'admin-tool-picker']) {
      expect(operations).toContain(text);
    }
    expect(operations).toContain('type="checkbox"');
    expect(operations).toContain('Approve all 6 SKUs');
    expect(operations).toContain('approve_live_paypal_catalog');
    expect(operations).not.toContain("from('admins').upsert");
    expect(adminPanel.indexOf('<AdminOperations')).toBeLessThan(adminPanel.indexOf('<h2>Platform features</h2>'));
    expect(adminPanel).toContain('Registered profiles (users)');
    expect(auth).toContain("existingEmail ? 'notice-warning' : 'notice-success'");
  });

  it('checks the switches at new checkout creation and filters inactive products', () => {
    expect(checkout).toContain('assertPlatformPaymentControls');
    expect(checkout).toContain("product.product_type === 'credits'");
    expect(products).toContain('getPlatformPaymentControls');
    expect(products).toContain('controls.credits_enabled');
    expect(products).toContain('controls.front_end_payments_enabled');
  });
});
