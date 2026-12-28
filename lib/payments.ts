import { createHmac, timingSafeEqual } from 'node:crypto';
import { ApiError } from '@/lib/api-error';

export function sandboxPaymentsEnabled() {
  return (process.env.PAYMENT_MODE ?? 'sandbox') === 'sandbox' && process.env.NODE_ENV !== 'production';
}

export function requireSandboxPayments() {
  if (!sandboxPaymentsEnabled()) {
    throw new ApiError('Sandbox payments are not enabled in this environment.', 503);
  }
}

export function verifyWebhookSignature(rawBody: string, signature: string | null, secret?: string) {
  if (!secret || !signature) return false;
  const expected = `sha256=${createHmac('sha256', secret).update(rawBody).digest('hex')}`;
  const actualBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);
  return actualBuffer.length === expectedBuffer.length && timingSafeEqual(actualBuffer, expectedBuffer);
}
