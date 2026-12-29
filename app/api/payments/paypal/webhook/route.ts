import { ApiError, apiErrorResponse } from '@/lib/api-error';
import { getServerSupabase } from '@/lib/server-supabase';
import { getPaymentRuntime, type CaptureResult } from '@/lib/server/payment-providers';
import {
  captureAmountMatches,
  isManualReconciliationError,
  recordProviderCapture,
  safeProviderPayload,
  type PurchaseRecord,
} from '@/lib/server/payment-workflow';

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function stringField(value: Record<string, unknown> | null, key: string) {
  const field = value?.[key];
  return typeof field === 'string' && field.trim() ? field.trim() : null;
}

function requiredString(value: Record<string, unknown>, key: string) {
  const field = stringField(value, key);
  if (!field) throw new ApiError(`Missing PayPal ${key}.`, 400);
  return field;
}

function captureAmount(resource: Record<string, unknown>): CaptureResult['amount'] {
  const amount = record(resource.amount);
  const value = stringField(amount, 'value');
  const currency = stringField(amount, 'currency_code');
  return value && currency ? { value, currency } : null;
}

function manualReview(reason: string) {
  return Response.json({ received: true, reconciliation: 'manual_review', reason }, { status: 202 });
}

export async function POST(request: Request) {
  try {
    const runtime = getPaymentRuntime();
    if (runtime.provider.name !== 'paypal' || runtime.transport !== 'rest' || !runtime.provider.verifyWebhook) {
      throw new ApiError('PayPal-native webhook verification is not configured.', 503);
    }
    const rawBody = await request.text();
    let event: Record<string, unknown>;
    try {
      const parsed: unknown = JSON.parse(rawBody);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('not an object');
      event = parsed as Record<string, unknown>;
    } catch {
      throw new ApiError('Invalid webhook JSON.', 400);
    }
    const eventId = requiredString(event, 'id');
    const eventType = requiredString(event, 'event_type');
    const isCapture = eventType.startsWith('PAYMENT.CAPTURE.');
    const verified = await runtime.provider.verifyWebhook(event, request.headers);
    if (!verified) throw new ApiError('Invalid PayPal webhook signature.', 401);

    const supabase = getServerSupabase();
    if (!isCapture) {
      // Approval and other informational events do not fulfill a purchase.
      return Response.json({ received: true, ignored: true });
    }
    const resource = record(event.resource);
    if (!resource) return manualReview('A verified capture event has no resource and was not applied.');
    const related = record(record(resource.supplementary_data)?.related_ids);
    const orderId = stringField(related, 'order_id') || stringField(resource, 'order_id');
    if (!orderId) return manualReview('A verified capture event has no order reference and was not applied.');

    const { data: purchase, error: purchaseError } = await supabase
      .from('purchases')
      .select('id,user_id,sku,amount,currency,status,provider,checkout_session_id,provider_reference_id,provider_capture_id,checkout_url,receipt_email_sent_at')
      .eq('checkout_session_id', orderId)
      .maybeSingle();
    if (purchaseError) throw purchaseError;
    if (!purchase || purchase.provider !== runtime.recordProvider) {
      return Response.json({ received: true, ignored: true });
    }
    const recordPurchase = purchase as PurchaseRecord;

    const captureId = stringField(related, 'capture_id')
      || stringField(resource, 'capture_id')
      || (eventType === 'PAYMENT.CAPTURE.REFUNDED' ? recordPurchase.provider_capture_id : stringField(resource, 'id'));
    const status = eventType === 'PAYMENT.CAPTURE.COMPLETED' ? 'paid'
      : eventType === 'PAYMENT.CAPTURE.REFUNDED' ? 'refunded'
        : eventType === 'PAYMENT.CAPTURE.DENIED' ? 'failed' : 'pending';
    if (status === 'pending') return Response.json({ received: true, ignored: true });
    if ((status === 'paid' || status === 'refunded') && !captureAmount(resource)) {
      return manualReview('A verified capture event is missing its amount or currency and was not applied.');
    }
    if ((status === 'paid' || status === 'refunded') && !captureId) {
      return manualReview('A verified capture event is missing its capture ID and was not applied.');
    }
    const providerStatus = stringField(resource, 'status') || eventType;
    if ((status === 'paid' || status === 'refunded') && providerStatus !== 'COMPLETED') {
      return manualReview('A verified capture event has a contradictory provider status and was not applied.');
    }

    const capture: CaptureResult = {
      providerReference: orderId,
      status,
      providerStatus,
      captureId,
      payerId: stringField(record(resource.payer), 'payer_id'),
      amount: captureAmount(resource),
    };
    if ((status === 'paid' || status === 'refunded') && !captureAmountMatches(capture, recordPurchase)) {
      // ApplyKit currently supports full refunds only. A verified partial refund
      // or mismatched capture must not be interpreted as a whole-purchase change.
      return manualReview(status === 'refunded'
        ? 'Only a full capture refund with the original amount and currency is automatically reconciled.'
        : 'The verified capture amount or currency does not match the purchase and was not applied.');
    }
    await recordProviderCapture(supabase, recordPurchase, capture);
    const { error } = await supabase.rpc('fulfill_purchase_verified', {
      p_purchase_id: recordPurchase.id,
      p_provider: runtime.recordProvider,
      p_provider_event_id: eventId,
      p_status: status,
      p_provider_customer_id: capture.payerId,
      p_provider_reference_id: orderId,
      p_payload: safeProviderPayload({
        event_id: eventId,
        event_type: eventType,
        order_id: orderId,
        capture_id: captureId,
        status: capture.providerStatus,
      }),
      p_verification: {
        status: 'verified',
        provider: runtime.recordProvider,
        method: 'paypal_native_webhook',
        event_id: eventId,
      },
    });
    if (error) {
      if (isManualReconciliationError(error)) {
        return manualReview('The verified event conflicts with the purchase state and was not applied.');
      }
      if (status === 'refunded' && error.message.includes('insufficient credit balance')) {
        return manualReview('The provider refund was verified, but used credits cannot be clawed back automatically.');
      }
      throw error;
    }
    return Response.json({ received: true });
  } catch (caught) {
    return apiErrorResponse(caught);
  }
}
