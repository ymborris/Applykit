import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PAID_OUTPUTS } from '@/src/lib/monetization';

const migration = readFileSync('supabase/migrations/20261228000010_paypal_sandbox_first.sql', 'utf8');
const documentMigration = readFileSync('supabase/migrations/20261228000011_live_payments_and_document_credits.sql', 'utf8');
const productsRoute = readFileSync('app/api/payments/products/route.ts', 'utf8');
const checkoutRoute = readFileSync('app/api/payments/checkout/route.ts', 'utf8');
const providerSource = readFileSync('lib/server/payment-providers.ts', 'utf8');

describe('PayPal sandbox-first catalog', () => {
  it('contains exactly six USD products and keeps only subscription anchors inactive', () => {
    for (const row of [
      "('credits_single', 1, 2.99, 'USD', false",
      "('credits_starter', 5, 4.99, 'USD', false",
      "('credits_creator', 20, 14.99, 'USD', false",
      "('job_search_pass_30d', 0, 7.99, 'USD', false",
      "('student_pass_90d', 0, 14.99, 'USD', false",
      "('all_access_pass_90d', 0, 24.99, 'USD', false",
    ]) expect(migration).toContain(row);
    for (const sku of ['pdf_image_plus_monthly', 'pdf_image_plus_yearly', 'seller_pro_monthly', 'seller_pro_yearly']) {
      expect(migration).toContain(`('${sku}', 0,`);
    }
    expect(migration).toContain("sku not in (");
    for (const sku of ['credits_single', 'credits_starter', 'credits_creator', 'job_search_pass_30d', 'student_pass_90d', 'all_access_pass_90d']) {
      expect(migration).toContain(`'${sku}'`);
    }
  });

  it('allows sandbox approval without inventing a user but keeps live approval mandatory', () => {
    expect(productsRoute).toContain(".in('sku', [...PAYPAL_ORDER_PRODUCT_CODES])");
    expect(checkoutRoute).toContain('isPayPalOrderProduct(sku)');
    expect(migration).toContain('product is not in the six-product PayPal catalog');
    expect(productsRoute).toContain("if (runtime.mode === 'live')");
    expect(productsRoute).toContain(".not('approved_by', 'is', null)");
    expect(checkoutRoute).toContain("(runtime.mode === 'live' && !product.approved_by)");
    expect(migration).toContain("if p_provider = 'paypal:live' and v_product.approved_by is null then");
    expect(migration).toContain('live product catalog approval requires an approved_by user');
  });

  it('uses one-time PayPal orders and does not create PayPal subscription records', () => {
    expect(providerSource).toContain("intent: 'CAPTURE'");
    expect(providerSource).not.toContain('billing_plan');
    expect(migration).toContain("p_provider not like 'paypal:%'");
    expect(migration).toContain('do not create an auto-renewing subscription');
    expect(migration).toContain("provider_subscription_id like 'purchase:%'");
    expect(migration).toContain('set cancel_at_period_end = true');
  });

  it('keeps Job, Student, and General pass scopes aligned with the matrix', () => {
    const toolsFor = (pass: 'job-search-pass' | 'student-pass' | 'general-pass') => PAID_OUTPUTS
      .filter((output) => output.allowedPasses.includes(pass))
      .map((output) => output.tool)
      .sort();
    expect(toolsFor('job-search-pass')).toEqual([
      'passport-full', 'ai-background-full', 'pdf-ocr-docx',
      'cv-export', 'cover-letter-export', 'application-bundle-export',
      'pdf-edit', 'edit_pdf', 'translate_block', 'advanced-grammar',
    ].sort());
    expect(toolsFor('student-pass')).toEqual([
      'pdf-ocr-docx', 'flashcard-pdf', 'pdf-edit', 'edit_pdf', 'translate_block',
      'plagiarism-report', 'ai-essay', 'advanced-grammar', 'ai-summary',
      'ai-flashcards', 'ai-practice-test', 'paraphraser',
    ].sort());
    expect(toolsFor('general-pass')).toEqual(PAID_OUTPUTS
      .filter((output) => output.tool !== 'translate-pdf')
      .map((output) => output.tool)
      .sort());
    expect(migration).toContain("where tool = 'ai-background-batch'");
    expect(migration).toContain("set allowed_pass_types = '{}'::text[]");
    expect(documentMigration).toContain("where tool = 'application-bundle-export'");
    expect(documentMigration).toContain('credit_cost = 2');
    expect(documentMigration).toContain("allowed_pass_types = array['job-search-pass'], available = true");
    expect(documentMigration).toContain('reserve_application_bundle_v2');
    expect(documentMigration).toContain('complete_application_bundle');
    expect(documentMigration).toContain('release_application_bundle');
    expect(documentMigration).toContain('approve_live_paypal_catalog');
    expect(documentMigration).toContain('owner approval required for live PayPal catalog');
    expect(documentMigration).toContain('email_confirmed_at is not null');
    expect(documentMigration).toContain('catalog terms do not match');
    expect(documentMigration).toContain('anchors must remain inactive');
  });
});
