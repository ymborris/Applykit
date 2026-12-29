import { ApiError, apiErrorResponse } from '@/lib/api-error';
import { verifyWebhookSignature } from '@/lib/payments';
import { getServerSupabase } from '@/lib/server-supabase';
import { getPaymentRuntime } from '@/lib/server/payment-providers';
import { isManualReconciliationError } from '@/lib/server/payment-workflow';

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const purchaseStatuses: Record<string, string> = {
  'purchase.paid': 'paid',
  'purchase.failed': 'failed',
  'purchase.cancelled': 'cancelled',
  'purchase.refunded': 'refunded',
};

function requiredString(record: Record<string, unknown>, key: string) {
  const value = record[key];
  if (typeof value !== 'string' || !value.trim()) throw new ApiError(`Missing ${key}.`, 400);
  return value.trim();
}

function optionalString(record: Record<string, unknown>, key: string) {
  const value = record[key];
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function uuidField(record: Record<string, unknown>, key: string) {
  const value = requiredString(record, key);
  if (!uuidPattern.test(value)) throw new ApiError(`Invalid ${key}.`, 400);
  return value;
}

function optionalUuidField(record: Record<string, unknown>, key: string) {
  const value = optionalString(record, key);
  if (value && !uuidPattern.test(value)) throw new ApiError(`Invalid ${key}.`, 400);
  return value;
}

function dateField(record: Record<string, unknown>, key: string) {
  const value = optionalString(record, key);
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new ApiError(`Invalid ${key}.`, 400);
  return date.toISOString();
}

// Do not persist the raw webhook body. Providers must not send card data, and
// ApplyKit stores only the small metadata set needed for audit and fulfillment.
function safeEventPayload(event: Record<string, unknown>) {
  const payload: Record<string, unknown> = {
    provider: requiredString(event, 'provider'),
    event_id: requiredString(event, 'event_id'),
    type: requiredString(event, 'type'),
  };
  for (const key of ['purchase_id', 'provider_customer_id', 'provider_reference_id']) {
    const value = optionalString(event, key);
    if (value) payload[key] = value;
  }
  return payload;
}

export async function POST(request: Request) {
  try {
    const rawBody = await request.text();
    const runtime = getPaymentRuntime();
    if (runtime.provider.name !== 'sandbox' || runtime.transport !== 'mock' || runtime.mode !== 'sandbox') {
      throw new ApiError('The generic HMAC webhook is only available for the default sandbox mock provider.', 503);
    }
    const secret = process.env.PAYMENT_WEBHOOK_SECRET;
    if (!secret) throw new ApiError('Payment webhook is not configured.', 503);
    if (!verifyWebhookSignature(rawBody, request.headers.get('x-applykit-signature'), secret)) {
      throw new ApiError('Invalid webhook signature.', 401);
    }

    let event: Record<string, unknown>;
    try {
      const parsed: unknown = JSON.parse(rawBody);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('not an object');
      event = parsed as Record<string, unknown>;
    } catch {
      throw new ApiError('Invalid webhook JSON.', 400);
    }
    const provider = requiredString(event, 'provider');
    if (provider !== 'sandbox') {
      throw new ApiError('This HMAC endpoint is for sandbox events only. Use the PayPal-native webhook for PayPal events.', 400);
    }
    const eventId = requiredString(event, 'event_id');
    const type = requiredString(event, 'type');
    const payload = safeEventPayload(event);
    const supabase = getServerSupabase();

    if (purchaseStatuses[type]) {
      const { error } = await supabase.rpc('fulfill_purchase_verified', {
        p_purchase_id: uuidField(event, 'purchase_id'),
        p_provider: provider,
        p_provider_event_id: eventId,
        p_status: purchaseStatuses[type],
        p_provider_customer_id: optionalString(event, 'provider_customer_id'),
        p_provider_reference_id: optionalString(event, 'provider_reference_id'),
        p_payload: payload,
        p_verification: { status: 'verified', provider, method: 'hmac_webhook', event_id: eventId },
      });
      if (error) {
        if (isManualReconciliationError(error)) {
          return Response.json({
            received: true,
            reconciliation: 'manual_review',
            reason: 'The verified event conflicts with the purchase state and was not applied.',
          }, { status: 202 });
        }
        throw error;
      }
      return Response.json({ received: true });
    }

    if (type === 'subscription.updated' || type === 'subscription.cancelled' || type === 'subscription.refunded') {
      if (!event.subscription || typeof event.subscription !== 'object' || Array.isArray(event.subscription)) {
        throw new ApiError('Missing subscription.', 400);
      }
      const subscription = event.subscription as Record<string, unknown>;
      const subscriptionPayload = {
        ...payload,
        subscription: {
          provider_subscription_id: requiredString(subscription, 'provider_subscription_id'),
          status: requiredString(subscription, 'status'),
          current_period_start: optionalString(subscription, 'current_period_start'),
          current_period_end: optionalString(subscription, 'current_period_end'),
          cancel_at_period_end: subscription.cancel_at_period_end === true,
          pass_type: optionalString(subscription, 'pass_type'),
        },
      };
      const { error } = await supabase.rpc('record_subscription_event', {
        p_user_id: uuidField(event, 'user_id'),
        p_provider: provider,
        p_provider_event_id: eventId,
        p_event_type: type,
        p_provider_subscription_id: requiredString(subscription, 'provider_subscription_id'),
        p_status: requiredString(subscription, 'status'),
        p_current_period_start: dateField(subscription, 'current_period_start'),
        p_current_period_end: dateField(subscription, 'current_period_end'),
        p_cancel_at_period_end: subscription.cancel_at_period_end === true,
        p_pass_type: optionalString(subscription, 'pass_type'),
        p_purchase_id: optionalUuidField(event, 'purchase_id'),
        p_payload: subscriptionPayload,
      });
      if (error) throw error;
      return Response.json({ received: true });
    }

    throw new ApiError('Unsupported webhook event type.', 400);
  } catch (caught) {
    return apiErrorResponse(caught);
  }
}
