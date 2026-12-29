import { ApiError, apiErrorResponse } from '@/lib/api-error';
import { getRequestUser, getServerSupabase } from '@/lib/server-supabase';
import { getPaymentRuntime } from '@/lib/server/payment-providers';
import {
  providerEventId,
  safeProviderPayload,
  uuidPattern,
  type PurchaseRecord,
} from '@/lib/server/payment-workflow';

export async function POST(request: Request) {
  try {
    const user = await getRequestUser(request);
    const runtime = getPaymentRuntime();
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
    if (record.status === 'cancelled') return Response.json({ ok: true, alreadyCancelled: true });
    if (record.status !== 'pending' || record.provider !== runtime.recordProvider) {
      throw new ApiError('Only a pending purchase in the current payment mode can be cancelled.', 409);
    }
    if (record.provider_capture_id) {
      throw new ApiError('A capture has already been started for this purchase. Reconcile it before cancelling locally.', 409);
    }

    const reference = record.checkout_session_id || record.provider_reference_id || record.id;
    if (runtime.transport === 'mock') {
      if (runtime.mode !== 'sandbox') throw new ApiError('Mock cancellation is only available in sandbox mode.', 503);
      const result = await runtime.provider.cancelCheckout({ providerReference: reference });
      if (result.status !== 'cancelled') throw new ApiError('The test checkout could not be cancelled.', 409);
    } else {
      if (runtime.provider.name !== 'paypal' || !runtime.provider.getCheckoutStatus) {
        throw new ApiError('This payment provider does not support safe cancellation.', 409);
      }
      // PayPal can approve an order after this pending row was created. Never
      // close it locally without checking the provider's current state.
      const providerOrder = await runtime.provider.getCheckoutStatus({ providerReference: reference });
      if (providerOrder.providerReference !== reference || providerOrder.status !== 'CREATED') {
        throw new ApiError('The provider order is no longer in its initial state. Reconcile the purchase before cancelling locally.', 409);
      }
    }
    // PayPal Orders API has no general cancel-order operation. This narrow RPC
    // closes only a pending row and never performs fulfillment or ledger changes.
    const { error } = await supabase.rpc('cancel_pending_purchase', {
      p_purchase_id: purchaseId,
      p_user_id: user.id,
      p_provider: runtime.recordProvider,
      p_provider_event_id: providerEventId(runtime, purchaseId, 'cancelled'),
      p_payload: safeProviderPayload({ event_type: 'purchase.cancelled', status: 'CANCELLED' }),
    });
    if (error) throw error;
    return Response.json({ ok: true });
  } catch (caught) {
    return apiErrorResponse(caught);
  }
}
