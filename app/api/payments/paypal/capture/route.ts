import { ApiError, apiErrorResponse } from '@/lib/api-error';
import { getRequestUser, getServerSupabase } from '@/lib/server-supabase';
import { getPaymentRuntime } from '@/lib/server/payment-providers';
import {
  assertCaptureAmount,
  recordProviderCapture,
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
    if (!record.checkout_session_id || !orderId || orderId !== record.checkout_session_id) {
      throw new ApiError('The PayPal order does not match this purchase.', 409);
    }
    if (record.provider_capture_id) {
      // The first capture response may have been lost after PayPal captured the
      // order. Never capture it a second time; wait for the signed webhook.
      return Response.json({
        ok: false,
        status: 'pending',
        reconciliation: 'webhook_required',
        captureStatus: 'RECORDED',
      });
    }

    const capture = await runtime.provider.captureCheckout({ providerReference: orderId });
    if (capture.status === 'paid') assertCaptureAmount(capture, record);
    // A return/capture response is useful for reconciliation, but it is not a
    // substitute for the signed webhook. Record identifiers only; the verified
    // PayPal webhook is the sole path that can grant a REST purchase.
    await recordProviderCapture(supabase, record, capture);
    return Response.json({
      ok: false,
      status: 'pending',
      captureStatus: capture.status,
      providerStatus: capture.providerStatus,
      reconciliation: 'webhook_required',
    });
  } catch (caught) {
    return apiErrorResponse(caught);
  }
}
