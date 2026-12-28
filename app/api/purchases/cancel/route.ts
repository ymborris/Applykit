import { ApiError, apiErrorResponse } from '@/lib/api-error';
import { requireSandboxPayments } from '@/lib/payments';
import { getRequestUser, getServerSupabase } from '@/lib/server-supabase';

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: Request) {
  try {
    requireSandboxPayments();
    const user = await getRequestUser(request);
    const body = await request.json() as { purchaseId?: string };
    const purchaseId = body.purchaseId?.trim() ?? '';
    if (!uuidPattern.test(purchaseId)) throw new ApiError('A valid purchase ID is required.', 400);

    const supabase = getServerSupabase();
    const { data: purchase, error: purchaseError } = await supabase
      .from('purchases')
      .select('id,user_id,status,provider')
      .eq('id', purchaseId)
      .eq('user_id', user.id)
      .maybeSingle();
    if (purchaseError) throw purchaseError;
    if (!purchase) throw new ApiError('Purchase not found.', 404);
    if (purchase.status !== 'pending') throw new ApiError('Only pending purchases can be cancelled here.', 409);
    if (purchase.provider !== 'sandbox') throw new ApiError('Cancellation must use the payment provider.', 409);

    const { error } = await supabase.rpc('fulfill_purchase', {
      p_purchase_id: purchaseId,
      p_provider: 'sandbox',
      p_provider_event_id: `sandbox:${purchaseId}:cancelled`,
      p_status: 'cancelled',
      p_payload: { source: 'sandbox', action: 'cancel_pending_purchase' },
    });
    if (error) throw error;
    return Response.json({ ok: true });
  } catch (caught) {
    return apiErrorResponse(caught);
  }
}
