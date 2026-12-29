import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  assertCaptureAmount,
  getSiteOrigin,
  type PurchaseRecord,
} from '@/lib/server/payment-workflow';
import type { CaptureResult } from '@/lib/server/payment-providers';

const migration = readFileSync('supabase/migrations/20261228000005_provider_checkout.sql', 'utf8');
const paypalWebhook = readFileSync('app/api/payments/paypal/webhook/route.ts', 'utf8');
const genericWebhook = readFileSync('app/api/payments/webhook/route.ts', 'utf8');

const purchase: PurchaseRecord = {
  id: '00000000-0000-4000-8000-000000000001',
  user_id: '00000000-0000-4000-8000-000000000002',
  sku: 'paid_credits',
  amount: '9.99',
  currency: 'USD',
  status: 'pending',
  provider: 'paypal:live',
  checkout_session_id: 'ORDER-1',
  provider_reference_id: 'ORDER-1',
  provider_capture_id: null,
  checkout_url: 'https://www.paypal.com/approve',
  receipt_email_sent_at: null,
};

const capture: CaptureResult = {
  providerReference: 'ORDER-1',
  status: 'paid',
  providerStatus: 'COMPLETED',
  captureId: 'CAPTURE-1',
  payerId: null,
  amount: { value: '9.99', currency: 'USD' },
};

afterEach(() => vi.unstubAllEnvs());

describe('payment workflow safeguards', () => {
  it('accepts only the exact capture amount and currency', () => {
    expect(() => assertCaptureAmount(capture, purchase)).not.toThrow();
    expect(() => assertCaptureAmount({ ...capture, amount: { value: '9.98', currency: 'USD' } }, purchase)).toThrow('does not match');
    expect(() => assertCaptureAmount({ ...capture, amount: { value: '9.99', currency: 'EUR' } }, purchase)).toThrow('does not match');
  });

  it('uses HTTPS for live return URLs and allows local sandbox previews', () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', '');
    expect(getSiteOrigin(new Request('http://localhost:3000/api/payments/checkout'), 'sandbox')).toBe('http://localhost:3000');
    expect(() => getSiteOrigin(new Request('http://localhost:3000/api/payments/checkout'), 'live')).toThrow('HTTPS');
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://applykit.example/some/path');
    expect(getSiteOrigin(new Request('http://localhost:3000/api/payments/checkout'), 'live')).toBe('https://applykit.example');
  });

  it('adds provider checkout functions without seeding invented paid prices', () => {
    for (const name of ['create_provider_checkout', 'attach_provider_checkout', 'record_provider_capture', 'mark_purchase_receipt_sent']) {
      expect(migration).toContain(name);
      expect(migration).toContain(`grant execute on function public.${name}`);
    }
    expect(migration).toContain('revoke all on function');
    expect(migration).not.toContain('insert into public.credit_products');
  });

  it('keeps generic HMAC events sandbox-only and uses native PayPal verification', () => {
    expect(genericWebhook).toContain("provider !== 'sandbox'");
    expect(paypalWebhook).toContain('verifyWebhook(event, request.headers)');
    expect(paypalWebhook).toContain('captureAmountMatches');
    expect(paypalWebhook).toContain('manualReview');
    expect(paypalWebhook).not.toContain('verifyWebhookSignature');
  });
});
