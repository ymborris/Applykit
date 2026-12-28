import type { SupabaseClient } from '@supabase/supabase-js';
import { ApiError } from '@/lib/api-error';
import type { CaptureResult, PaymentRuntime } from '@/lib/server/payment-providers';

export const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type PurchaseRecord = {
  id: string;
  user_id: string;
  sku: string | null;
  amount: number | string;
  currency: string;
  status: string;
  provider: string | null;
  checkout_session_id: string | null;
  provider_reference_id: string | null;
  provider_capture_id: string | null;
  checkout_url: string | null;
  receipt_email_sent_at: string | null;
};

export function getSiteOrigin(request: Request, mode: 'sandbox' | 'live') {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  let url: URL;
  try {
    url = new URL(configured || request.url);
  } catch {
    throw new ApiError('The site URL is not configured correctly.', 503);
  }
  const localHttp = url.protocol === 'http:' && ['localhost', '127.0.0.1', '::1'].includes(url.hostname);
  if (url.protocol !== 'https:' && !(mode === 'sandbox' && localHttp)) {
    throw new ApiError('Payment return URLs require HTTPS.', 503);
  }
  return url.origin;
}

export function assertCaptureAmount(capture: CaptureResult, purchase: PurchaseRecord, required = true) {
  if (!capture.amount) {
    if (required) throw new ApiError('PayPal did not return a capture amount.', 502);
    return;
  }
  const expected = Number(purchase.amount);
  const actual = Number(capture.amount.value);
  if (!Number.isFinite(expected) || !Number.isFinite(actual)
    || expected.toFixed(2) !== actual.toFixed(2)
    || capture.amount.currency.toUpperCase() !== purchase.currency.toUpperCase()) {
    throw new ApiError('PayPal capture amount or currency does not match the purchase.', 409);
  }
}

export async function recordProviderCapture(
  supabase: SupabaseClient,
  purchase: PurchaseRecord,
  capture: CaptureResult,
) {
  const { error } = await supabase.rpc('record_provider_capture', {
    p_purchase_id: purchase.id,
    p_user_id: purchase.user_id,
    p_provider: purchase.provider,
    p_capture_id: capture.captureId,
    p_provider_reference_id: capture.providerReference,
  });
  if (error) throw error;
}

export function providerEventId(runtime: PaymentRuntime, purchaseId: string, status: string, captureId?: string | null) {
  return `${runtime.recordProvider}:${purchaseId}:${status}${captureId ? `:${captureId}` : ''}`;
}

export function safeProviderPayload(value: Record<string, unknown>) {
  const payload: Record<string, unknown> = {};
  for (const key of ['event_id', 'event_type', 'order_id', 'capture_id', 'status']) {
    const field = value[key];
    if (typeof field === 'string' && field.trim()) payload[key] = field.trim();
  }
  return payload;
}
