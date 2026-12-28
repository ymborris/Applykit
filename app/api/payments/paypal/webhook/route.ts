import { ApiError, apiErrorResponse } from '@/lib/api-error';
import { getServerSupabase } from '@/lib/server-supabase';
import { getPaymentRuntime, type CaptureResult } from '@/lib/server/payment-providers';
import {
  assertCaptureAmount,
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
    await runtime.provider.verifyWebhook(event, request.headers);

    const supabase = getServerSupabase();
    const resource = record(event.resource);
    if (!resource) {
      // Approval and other informational events do not fulfill a purchase.
      return Response.json({ received: true, ignored: true });
    }
    const related = record(record(resource.supplementary_data)?.related_ids);
    const orderId = stringField(related, 'order_id') || stringField(resource, 'order_id');
    if (!orderId) return Response.json({ received: true, ignored: true });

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
    const isCapture = eventType.startsWith('PAYMENT.CAPTURE.');
    if (!isCapture) return Response.json({ received: true, ignored: true });

    const captureId = stringField(related, 'capture_id')
      || stringField(resource, 'capture_id')
      || (eventType === 'PAYMENT.CAPTURE.REFUNDED' ? recordPurchase.provider_capture_id : stringField(resource, 'id'));
    const status = eventType === 'PAYMENT.CAPTURE.COMPLETED' ? 'paid'
      : eventType === 'PAYMENT.CAPTURE.REFUNDED' ? 'refunded'
        : eventType === 'PAYMENT.CAPTURE.DENIED' ? 'failed' : 'pending';
    if (status === 'pending') return Response.json({ received: true, ignored: true });
    if ((status === 'paid' || status === 'refunded') && !captureAmount(resource)) {
      return Response.json({ received: true, ignored: true });
    }
    if (status === 'refunded' && recordPurchase.status !== 'paid') {
      return Response.json({ received: true, ignored: true });
    }

    const capture: CaptureResult = {
      providerReference: orderId,
      status,
      providerStatus: stringField(resource, 'status') || eventType,
      captureId,
      payerId: stringField(record(resource.payer), 'payer_id'),
      amount: captureAmount(resource),
    };
    if (status === 'paid' || status === 'refunded') assertCaptureAmount(capture, recordPurchase);
    await recordProviderCapture(supabase, recordPurchase, capture);
    const { error } = await supabase.rpc('fulfill_purchase', {
      p_purchase_id: recordPurchase.id,
      p_provider: runtime.recordProvider,
      p_provider_event_id: `${runtime.recordProvider}:webhook:${eventId}`,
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
    });
    if (error) throw error;
    return Response.json({ received: true });
  } catch (caught) {
    return apiErrorResponse(caught);
  }
}
