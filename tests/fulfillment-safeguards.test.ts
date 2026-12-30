import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { getPaymentRuntime } from '@/lib/server/payment-providers';
import { isManualReconciliationError, purchaseRefundTerms, verifiedEventMetadata } from '@/lib/server/payment-workflow';

const migration = readFileSync('supabase/migrations/20261228000006_pricing_ledger_fulfillment.sql', 'utf8');
const monetizationMigration = readFileSync('supabase/migrations/20261228000008_monetization_v2.sql', 'utf8');
const documentMigration = readFileSync('supabase/migrations/20261228000011_live_payments_and_document_credits.sql', 'utf8');
const captureRoute = readFileSync('app/api/payments/paypal/capture/route.ts', 'utf8');
const refundRoute = readFileSync('app/api/purchases/refund/route.ts', 'utf8');
const cancelRoute = readFileSync('app/api/purchases/cancel/route.ts', 'utf8');
const downloadRoute = readFileSync('app/api/downloads/route.ts', 'utf8');
const paypalCaptureRoute = readFileSync('app/api/payments/paypal/capture/route.ts', 'utf8');
const paidExportHook = readFileSync('lib/use-paid-export.ts', 'utf8');

describe('verified fulfillment and order snapshots', () => {
  it('revokes the legacy trusted fulfillment path and requires event provenance', () => {
    expect(migration).toContain('revoke all on function public.fulfill_purchase(uuid, text, text, text, text, text, jsonb) from service_role');
    expect(migration).toContain('grant execute on function public.fulfill_purchase_verified');
    expect(migration).toContain("coalesce(p_verification->>'status', '') <> 'verified'");
    expect(migration).toContain('live fulfillment requires a verified PayPal webhook');
    expect(migration).toContain('product_snapshot');
    expect(migration).toContain("catalog_status <> 'approved'");
    expect(migration).toContain('purchase is in a terminal state; manual reconciliation required');
    expect(migration).toContain("v_purchase.product_snapshot = '{}'::jsonb");
  });

  it('keeps idempotency retries serialized and separates mock from paid catalogs', () => {
    expect(migration).toContain("pg_advisory_xact_lock(hashtext('applykit:credit-entry')");
    expect(migration).toContain("pg_advisory_xact_lock(hashtext('applykit:download')");
    expect(migration).toContain('paid catalog products require a PayPal provider');
    expect(migration).toContain('mock fulfillment requires a zero-price sandbox purchase');
    expect(migration).toContain('update public.purchases as purchase');
    expect(migration).toContain('purchase order snapshot is missing; manual reconciliation required');
    expect(migration).toContain('where consumed_at is null and idempotency_key is null');
  });

  it('does not fulfill a REST capture directly and uses a narrow cancel RPC', () => {
    expect(captureRoute).toContain('reconciliation: \'webhook_required\'');
    expect(captureRoute).not.toContain("rpc('fulfill_purchase'");
    expect(cancelRoute).toContain("rpc('cancel_pending_purchase'");
    expect(cancelRoute).toContain('getCheckoutStatus');
    expect(cancelRoute).not.toContain("rpc('fulfill_purchase'");
    expect(paypalCaptureRoute).toContain('!record.checkout_session_id');
    expect(refundRoute).toContain('reconciliation: \'webhook_required\'');
    expect(refundRoute).toContain("rpc('fulfill_purchase_verified'");
    expect(refundRoute).toContain("runtime.recordProvider === 'sandbox' || runtime.recordProvider === 'paypal:sandbox'");
    expect(refundRoute).toContain('!localMockRefund');
    expect(paypalCaptureRoute).toContain('if (record.provider_capture_id)');
    expect(paypalCaptureRoute).toContain("captureStatus: 'RECORDED'");
  });

  it('builds verification metadata from the coherent payment runtime', () => {
    const runtime = getPaymentRuntime({});
    expect(verifiedEventMetadata(runtime, 'mock_capture', 'capture-1')).toEqual({
      status: 'verified',
      provider: 'sandbox',
      method: 'mock_capture',
      event_id: 'capture-1',
    });
  });

  it('requires a complete snapshot before initiating any refund', () => {
    const purchase = {
      id: '00000000-0000-4000-8000-000000000001',
      user_id: '00000000-0000-4000-8000-000000000002',
      sku: 'credits_starter', amount: '4.99', currency: 'USD', status: 'paid',
      provider: 'paypal:live', checkout_session_id: 'ORDER-1', provider_reference_id: 'ORDER-1',
      provider_capture_id: 'CAPTURE-1', checkout_url: null, receipt_email_sent_at: null,
      product_snapshot: null,
    };
    expect(() => purchaseRefundTerms(purchase)).toThrow('manual review');
    expect(() => purchaseRefundTerms({ ...purchase, provider: 'sandbox', amount: '0.00' }))
      .toThrow('manual review');
  });
  it('uses an order snapshot for refunds even after the catalog row is gone', () => {
    const purchase = {
      id: '00000000-0000-4000-8000-000000000001',
      user_id: '00000000-0000-4000-8000-000000000002',
      sku: 'credits_starter', amount: '4.99', currency: 'USD', status: 'paid',
      provider: 'paypal:live', checkout_session_id: 'ORDER-1', provider_reference_id: 'ORDER-1',
      provider_capture_id: 'CAPTURE-1', checkout_url: null, receipt_email_sent_at: null,
      product_snapshot: {
        sku: 'credits_starter', product_type: 'credits', credit_quantity: 5,
        interval_days: null, pass_type: null, price: 4.99, currency: 'USD',
      },
    };
    expect(purchaseRefundTerms(purchase)).toEqual({ productType: 'credits', creditQuantity: 5 });
    expect(() => purchaseRefundTerms({
      ...purchase,
      product_snapshot: { ...purchase.product_snapshot, price: 5.99 },
    })).toThrow('snapshot');
    expect(() => purchaseRefundTerms({
      ...purchase,
      product_snapshot: { ...purchase.product_snapshot, credit_quantity: null },
    })).toThrow('manual review');
    expect(() => purchaseRefundTerms({
      ...purchase,
      product_snapshot: { ...purchase.product_snapshot, interval_days: 0 },
    })).toThrow('invalid credit terms');
    expect(isManualReconciliationError({ message: 'purchase is in a terminal state; manual reconciliation required' })).toBe(true);
    expect(isManualReconciliationError({ message: 'provider event ID belongs to another record or unverified event' })).toBe(true);
    expect(isManualReconciliationError({ message: 'purchase order snapshot is missing; manual reconciliation required' })).toBe(true);
    expect(isManualReconciliationError({ message: 'live purchase order snapshot is missing' })).toBe(true);
    expect(isManualReconciliationError({ message: 'insufficient credit balance' })).toBe(false);
  });
});

describe('download authorization', () => {
  it('uses server-computed scoped costs and atomic reserve/complete/release RPCs', () => {
    expect(downloadRoute).toContain("rpc('reserve_download_v2'");
    expect(downloadRoute).toContain("rpc('quote_download_v2'");
    expect(downloadRoute).toContain('p_page_count: databaseCount');
    expect(downloadRoute).toContain('creditCostForOutput(tool, { unitCount, pageCount, wordCount, characterCount })');
    expect(downloadRoute).not.toContain('p_credit_cost');
    expect(downloadRoute).not.toContain('p_delta');
    expect(monetizationMigration).toContain('create or replace function public.reserve_download_v2');
    expect(monetizationMigration).toContain("elsif p_page_count is not null then");
    expect(monetizationMigration).toContain("status in ('reserved', 'consumed')");
    expect(documentMigration).toContain('create or replace function public.reserve_download_v3');
    expect(documentMigration).toContain('create or replace function public.quote_download_v2');
    expect(downloadRoute).toContain("rpc('reserve_application_bundle_v2'");
    expect(downloadRoute).toContain("rpc('quote_application_bundle_v2'");
    expect(downloadRoute).toContain("rpc('complete_application_bundle'");
    expect(downloadRoute).toContain("rpc('release_application_bundle'");
    expect(documentMigration).toContain('create table if not exists public.application_bundle_reservations');
    expect(documentMigration).toContain('rolls back the first child');
    expect(documentMigration).not.toContain('v_first_free');
    expect(documentMigration).not.toContain("hashtext('applykit:first-free')");
    expect(documentMigration).toContain('approve_live_paypal_catalog');
    expect(monetizationMigration).toContain('on conflict (slug) do nothing');
    expect(monetizationMigration).not.toContain('pdf-ocr-visual');
    expect(monetizationMigration).toContain('create or replace function public.reserve_download(');
    expect(monetizationMigration).toContain('return public.reserve_download_v2(p_user_id, p_tool, p_spec_slug, p_idempotency_key, 1, null)');
    // The applied 000006 function is intentionally left untouched. The later
    // scoped replacement rejects legacy/unavailable tools before any charge.
    expect(monetizationMigration).toContain("if p_tool = 'pdf-ocr-docx' then");
    expect(migration).toContain('create or replace function public.reserve_download(');
    expect(monetizationMigration).toContain('product_pass_type = any(coalesce(v_scope.allowed_pass_types');
    expect(migration).toContain('create or replace function public.complete_download');
    expect(migration).toContain('create or replace function public.release_download');
    expect(migration).toContain("'download_released:'");
    expect(migration).toContain('a consumed download cannot be released');
    expect(downloadRoute).toContain("tool === 'application-bundle-export' && idempotencyKey.length > 180");
    expect(downloadRoute).toContain('reservation && isProviderUnitKey(reservation.tool)');
    expect(documentMigration).toContain('length(p_idempotency_key) > 180');
    expect(documentMigration).toContain("pg_advisory_xact_lock(hashtext('applykit:download-v2'), hashtext(p_idempotency_key || ':cv-export'))");
    expect(documentMigration).toContain("pg_advisory_xact_lock(hashtext('applykit:download-v2'), hashtext(p_idempotency_key || ':cover-letter-export'))");
    expect(documentMigration).toContain('bundle child idempotency key belongs to a different export');
    expect(documentMigration.indexOf('bundle child idempotency key belongs to a different export'))
      .toBeGreaterThan(documentMigration.indexOf("p_idempotency_key || ':cover-letter-export'"));
    expect(paidExportHook).toContain('current.authorization.bundleId');
    expect(paidExportHook).toContain('Existing bundle document reservations reused without another charge.');
    expect(paidExportHook).toContain('Cached report unlock reused without another charge.');
  });
});
