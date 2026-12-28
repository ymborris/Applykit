import { ApiError, apiErrorResponse } from '@/lib/api-error';
import { getRequestUser, getServerSupabase } from '@/lib/server-supabase';
import { getPaymentRuntime } from '@/lib/server/payment-providers';
import {
  assertCaptureAmount,
  providerEventId,
  recordProviderCapture,
  safeProviderPayload,
  uuidPattern,
  type PurchaseRecord,
} from '@/lib/server/payment-workflow';

export async function POST(request: Request) {
  try {
    const user = await getRequestUser(request);
    const runtime = getPaymentRuntime();
    if (runtime.provider.name !== 'paypal' || runtime.transport !== 'rest') {
      throw new ApiError('PayPal REST checkout is not configured.', 503);
    }
    const body = await request.json().catch(() => ({})) as { purchaseId?: string; orderId?: string };
    const purchaseId = body.purchaseId?.trim() ?? '';
    if (!uuidPattern.test(purchaseId)) throw new ApiError('A valid purchase ID is required.', 400);

    const supabase = getServerSupabase();
    const { data: purchase, error: purchaseError } = await supabase
      .from('purchases')
      .select('id,user_id,sku,amount,currency,status,provider,checkout_session_id,provider_reference_id,provider_capture_id,checkout_url,receipt_email_sent_at')
      .eq('id', purchaseId)
      .eq('user_id', user.id)
      .maybeSingle();
    if (purchaseError) throw purchaseError;
    if (!purchase) throw new ApiError('Purchase not found.', 404);
    const record = purchase as PurchaseRecord;
    if (record.status === 'paid') return Response.json({ ok: true, alreadyPaid: true });
    if (record.status !== 'pending' || record.provider !== runtime.recordProvider) {
      throw new ApiError('This purchase is not a pending PayPal checkout in the current mode.', 409);
    }
    const orderId = body.orderId?.trim() || record.checkout_session_id || '';
    if (!orderId || (record.checkout_session_id && orderId !== record.checkout_session_id)) {
      throw new ApiError('The PayPal order does not match this purchase.', 409);
    }

    const capture = await runtime.provider.captureCheckout({ providerReference: orderId });
    if (capture.status === 'pending') {
      return Response.json({ ok: false, status: 'pending', providerStatus: capture.providerStatus });
    }
    if (capture.status === 'paid') assertCaptureAmount(capture, record);
    await recordProviderCapture(supabase, record, capture);
    const { error } = await supabase.rpc('fulfill_purchase', {
      p_purchase_id: purchaseId,
      p_provider: runtime.recordProvider,
      p_provider_event_id: providerEventId(runtime, purchaseId, capture.status, capture.captureId),
      p_status: capture.status,
      p_provider_customer_id: capture.payerId,
      p_provider_reference_id: capture.providerReference,
      p_payload: safeProviderPayload({
        event_type: 'paypal.order.captured',
        order_id: orderId,
        capture_id: capture.captureId,
        status: capture.providerStatus,
      }),
    });
    if (error) throw error;
    return Response.json({ ok: capture.status === 'paid', status: capture.status, providerStatus: capture.providerStatus });
  } catch (caught) {
    return apiErrorResponse(caught);
  }
}
