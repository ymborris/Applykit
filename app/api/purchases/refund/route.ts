import { ApiError, apiErrorResponse } from '@/lib/api-error';
import { getRequestUser, getServerSupabase } from '@/lib/server-supabase';
import { getPaymentRuntime } from '@/lib/server/payment-providers';
import {
  providerEventId,
  purchaseRefundTerms,
  safeProviderPayload,
  verifiedEventMetadata,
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
      .select('id,user_id,sku,amount,currency,status,provider,checkout_session_id,provider_reference_id,provider_capture_id,checkout_url,receipt_email_sent_at,product_snapshot')
      .eq('id', purchaseId)
      .eq('user_id', user.id)
      .maybeSingle();
    if (purchaseError) throw purchaseError;
    if (!purchase) throw new ApiError('Purchase not found.', 404);
    const record = purchase as PurchaseRecord;
    if (record.status === 'refunded') return Response.json({ ok: true, alreadyRefunded: true });
    if (record.status !== 'paid' || record.provider !== runtime.recordProvider) {
      throw new ApiError('Only a paid purchase in the current payment mode can be refunded.', 409);
    }
    if (!record.sku) throw new ApiError('The purchase product could not be found.', 409);

    // Check the same server-side credit rule before an external PayPal refund.
    // The final RPC remains authoritative if another ledger operation races us.
    const { data: balance, error: balanceError } = await supabase
      .from('credit_balances').select('current_balance').eq('user_id', record.user_id).maybeSingle();
    if (balanceError) throw balanceError;
    // A complete order snapshot remains sufficient if the catalog row was
    // later deactivated or removed. Empty legacy snapshots require manual review.
    const terms = purchaseRefundTerms(record);
    if (terms.productType === 'credits') {
      const currentBalance = balance?.current_balance ?? 0;
      if (terms.creditQuantity > 0 && currentBalance - terms.creditQuantity < 0) {
        throw new ApiError('This refund cannot reverse credits that have already been used. No provider refund was started; contact support for reconciliation.', 409);
      }
    }

    let refundReference = record.provider_capture_id;
    if (runtime.transport === 'mock') {
      if (runtime.mode !== 'sandbox') throw new ApiError('Mock refunds are only available in sandbox mode.', 503);
      refundReference = refundReference || record.checkout_session_id || record.provider_reference_id || record.id;
    } else if (runtime.provider.name === 'paypal') {
      if (!refundReference) throw new ApiError('No PayPal capture ID is recorded for this purchase.', 409);
    } else {
      throw new ApiError('This payment provider does not support refunds.', 409);
    }

    const result = await runtime.provider.refundCheckout({ captureId: refundReference });
    if (result.status === 'pending') return Response.json({ ok: false, status: 'pending' });
    if (result.status !== 'refunded') throw new ApiError('The provider refund was not completed.', 409);
    const localMockRefund = runtime.transport === 'mock'
      && runtime.mode === 'sandbox'
      && (runtime.recordProvider === 'sandbox' || runtime.recordProvider === 'paypal:sandbox');
    if (!localMockRefund) {
      // REST refunds are reversed only by the signed PayPal webhook. Both
      // explicit mock sandbox record providers have a local test webhook path.
      return Response.json({ ok: false, status: 'pending', reconciliation: 'webhook_required' });
    }
    const eventId = providerEventId(runtime, purchaseId, 'refunded', result.captureId || refundReference);
    const { error } = await supabase.rpc('fulfill_purchase_verified', {
      p_purchase_id: purchaseId,
      p_provider: runtime.recordProvider,
      p_provider_event_id: eventId,
      p_status: 'refunded',
      p_provider_reference_id: record.checkout_session_id || record.provider_reference_id,
      p_payload: safeProviderPayload({
        event_type: 'purchase.refunded',
        capture_id: record.provider_capture_id,
        refund_id: result.captureId,
        status: result.providerStatus,
      }),
      p_verification: verifiedEventMetadata(runtime, 'mock_refund', eventId),
    });
    if (error) {
      if (error.message.includes('insufficient credit balance')) {
        throw new ApiError('The provider refund may have completed, but the internal credit reversal needs manual reconciliation. No further refund was started.', 409);
      }
      throw error;
    }
    return Response.json({ ok: true });
  } catch (caught) {
    return apiErrorResponse(caught);
  }
}
