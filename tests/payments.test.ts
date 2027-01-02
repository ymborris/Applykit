import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { verifyWebhookSignature } from '@/lib/payments';

const migration = readFileSync('supabase/migrations/20261228000004_payment_management.sql', 'utf8');
const webhookRoute = readFileSync('app/api/payments/webhook/route.ts', 'utf8');

function signature(rawBody: string, secret: string) {
  return `sha256=${createHmac('sha256', secret).update(rawBody).digest('hex')}`;
}

describe('provider-agnostic payment safeguards', () => {
  it('verifies the exact raw body with a timing-safe HMAC comparison', () => {
    const rawBody = JSON.stringify({ provider: 'sandbox', event_id: 'evt_1', type: 'purchase.paid' });
    const secret = 'test-only-webhook-secret';
    expect(verifyWebhookSignature(rawBody, signature(rawBody, secret), secret)).toBe(true);
    expect(verifyWebhookSignature(`${rawBody} `, signature(rawBody, secret), secret)).toBe(false);
    expect(verifyWebhookSignature(rawBody, signature(rawBody, 'wrong-secret'), secret)).toBe(false);
    expect(verifyWebhookSignature(rawBody, null, secret)).toBe(false);
    expect(verifyWebhookSignature(rawBody, signature(rawBody, secret), undefined)).toBe(false);
  });

  it('keeps trusted fulfillment and sandbox checkout service-role only', () => {
    expect(migration).toContain('grant execute on function public.create_sandbox_checkout');
    expect(migration).toContain('grant execute on function public.fulfill_purchase');
    expect(migration).toContain('grant execute on function public.record_subscription_event');
    expect(migration).toContain('from public, anon, authenticated');
    expect(migration).toContain('enable row level security');
  });

  it('seeds only zero-price sandbox products and supports credit and pass fulfillment', () => {
    expect(migration).toContain("'sandbox_credits_4', 4, 0.00");
    expect(migration).toContain("'sandbox_job_search_pass', 0, 0.00");
    expect(migration).toContain("product_type = 'credits'");
    expect(migration).toContain("product_type = 'entitlement'");
    expect(migration).toContain("'purchase_refunded:'");
  });

  it('does not persist the raw webhook body', () => {
    expect(webhookRoute).toContain('safeEventPayload');
    expect(webhookRoute).not.toContain('p_payload: event');
    expect(webhookRoute).toContain('verifyWebhookSignature');
  });
});
