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
  product_snapshot?: Record<string, unknown> | null;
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

export function captureAmountMatches(capture: CaptureResult, purchase: PurchaseRecord): boolean {
  if (!capture.amount) return false;
  const expected = Number(purchase.amount);
  const actual = Number(capture.amount.value);
  return Number.isFinite(expected) && Number.isFinite(actual)
    && expected.toFixed(2) === actual.toFixed(2)
    && capture.amount.currency.toUpperCase() === purchase.currency.toUpperCase();
}

export function assertCaptureAmount(capture: CaptureResult, purchase: PurchaseRecord, required = true) {
  if (!capture.amount) {
    if (required) throw new ApiError('PayPal did not return a capture amount.', 502);
    return;
  }
  if (!captureAmountMatches(capture, purchase)) {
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

/**
 * Metadata attached only after the route has verified its provider event.
 * The database requires this provenance before it can fulfill a purchase.
 */
export function verifiedEventMetadata(
  runtime: PaymentRuntime,
  method: 'hmac_webhook' | 'mock_capture' | 'mock_refund' | 'paypal_native_webhook',
  eventId?: string,
) {
  return {
    status: 'verified' as const,
    provider: runtime.recordProvider,
    method,
    ...(eventId ? { event_id: eventId } : {}),
  };
}

export type PurchaseRefundTerms = {
  productType: 'credits' | 'entitlement';
  creditQuantity: number;
};

function snapshotNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function snapshotInteger(value: unknown): number | null {
  if (typeof value === 'number') return Number.isInteger(value) ? value : null;
  if (typeof value === 'string' && /^-?\d+$/.test(value.trim())) return Number(value);
  return null;
}

/**
 * Resolve refund terms only from the immutable order snapshot. Legacy rows
 * without a reconstructable snapshot require manual review; editable catalog
 * terms must never be substituted for the original order.
 */
export function purchaseRefundTerms(purchase: PurchaseRecord): PurchaseRefundTerms {
  const snapshot = purchase.product_snapshot;
  const hasSnapshot = Boolean(snapshot && typeof snapshot === 'object' && !Array.isArray(snapshot)
    && Object.keys(snapshot).length > 0);
  const requiredKeys = ['sku', 'product_type', 'credit_quantity', 'interval_days', 'pass_type', 'price', 'currency'];
  if (!hasSnapshot || !requiredKeys.every((key) => key in (snapshot ?? {}))
    || snapshot?.credit_quantity === null || snapshot?.price === null
    || snapshot?.product_type === null || snapshot?.currency === null) {
    throw new ApiError('This purchase has no complete order snapshot. Refund reconciliation requires manual review.', 409);
  }
  const snapshotPrice = snapshotNumber(snapshot?.price);
  const purchaseAmount = snapshotNumber(purchase.amount);
  if (snapshot?.sku !== purchase.sku
    || snapshotPrice === null || purchaseAmount === null
    || snapshotPrice.toFixed(2) !== purchaseAmount.toFixed(2)
    || snapshot?.currency !== purchase.currency) {
    throw new ApiError('The purchase order snapshot does not match its product or amount.', 409);
  }
  const productType = typeof snapshot?.product_type === 'string' ? snapshot.product_type : '';
  if (productType !== 'credits' && productType !== 'entitlement') {
    throw new ApiError('This product cannot be refunded.', 409);
  }
  const creditQuantity = snapshotInteger(snapshot?.credit_quantity);
  const rawIntervalDays = snapshot?.interval_days;
  const intervalDays = rawIntervalDays === null ? null : snapshotInteger(rawIntervalDays);
  if (creditQuantity === null || creditQuantity < 0
    || (rawIntervalDays !== null && intervalDays === null)
    || (intervalDays !== null && intervalDays < 1)) {
    throw new ApiError('The purchase has invalid credit terms.', 409);
  }
  return { productType, creditQuantity };
}

export function isManualReconciliationError(error: { message?: string } | null | undefined): boolean {
  const message = error?.message ?? '';
  return message.includes('terminal state')
    || message.includes('late event')
    || message.includes('only paid purchases can be refunded')
    || message.includes('unverified event')
    || message.includes('provider event ID belongs')
    || message.includes('purchase order snapshot is missing')
    || message.includes('live purchase order snapshot is missing')
    || message.includes('purchase order snapshot is incomplete')
    || message.includes('purchase order snapshot SKU mismatch')
    || message.includes('purchase amount does not match its order snapshot')
    || message.includes('purchase order snapshot contains invalid product terms');
}

export function safeProviderPayload(value: Record<string, unknown>) {
  const payload: Record<string, unknown> = {};
  for (const key of ['event_id', 'event_type', 'order_id', 'capture_id', 'status']) {
    const field = value[key];
    if (typeof field === 'string' && field.trim()) payload[key] = field.trim();
  }
  return payload;
}
