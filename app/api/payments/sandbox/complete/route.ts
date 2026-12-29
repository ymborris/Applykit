import { ApiError, apiErrorResponse } from '@/lib/api-error';
import { getRequestUser, getServerSupabase } from '@/lib/server-supabase';
import { getPaymentRuntime } from '@/lib/server/payment-providers';
import {
  assertCaptureAmount,
  providerEventId,
  recordProviderCapture,
  safeProviderPayload,
  verifiedEventMetadata,
  uuidPattern,
  type PurchaseRecord,
} from '@/lib/server/payment-workflow';

export async function POST(request: Request) {
  try {
    const user = await getRequestUser(request);
    const runtime = getPaymentRuntime();
    if (runtime.transport !== 'mock' || runtime.mode !== 'sandbox') {
      throw new ApiError('This purchase must be completed through the PayPal return flow.', 409);
    }
    const body = await request.json().catch(() => ({})) as { purchaseId?: string };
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
      throw new ApiError('This purchase cannot be completed in the current payment mode.', 409);
    }

    const reference = record.checkout_session_id || record.provider_reference_id || record.id;
    const capture = await runtime.provider.captureCheckout({ providerReference: reference });
    if (capture.status !== 'paid') throw new ApiError('The test payment was not completed.', 409);
    assertCaptureAmount(capture, record, false);
    await recordProviderCapture(supabase, record, capture);
    const eventId = providerEventId(runtime, purchaseId, 'paid', capture.captureId);
    const { error } = await supabase.rpc('fulfill_purchase_verified', {
      p_purchase_id: purchaseId,
      p_provider: runtime.recordProvider,
      p_provider_event_id: eventId,
      p_status: 'paid',
      p_provider_customer_id: capture.payerId,
      p_provider_reference_id: capture.providerReference,
      p_payload: safeProviderPayload({ event_type: 'sandbox.purchase.paid', capture_id: capture.captureId }),
      p_verification: verifiedEventMetadata(runtime, 'mock_capture', eventId),
    });
    if (error) throw error;
    return Response.json({ ok: true });
  } catch (caught) {
    return apiErrorResponse(caught);
  }
}
