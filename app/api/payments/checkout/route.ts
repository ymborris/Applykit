import { ApiError, apiErrorResponse } from '@/lib/api-error';
import { requireSandboxPayments } from '@/lib/payments';
import { getRequestUser, getServerSupabase } from '@/lib/server-supabase';

export async function POST(request: Request) {
  try {
    const user = await getRequestUser(request);
    requireSandboxPayments();
    const body = await request.json() as { sku?: string; idempotencyKey?: string };
    const sku = body.sku?.trim() ?? '';
    const clientKey = body.idempotencyKey?.trim() ?? '';
    if (!sku || clientKey.length < 8 || clientKey.length > 100) {
      throw new ApiError('A product and idempotency key are required.', 400);
    }

    const supabase = getServerSupabase();
    const idempotencyKey = `checkout:${user.id}:${sku}:${clientKey}`;
    const { data: existing, error: existingError } = await supabase
      .from('purchases')
      .select('id,checkout_session_id,status')
      .eq('idempotency_key', idempotencyKey)
      .eq('user_id', user.id)
      .maybeSingle();
    if (existingError) throw existingError;
    if (existing) {
      return Response.json({
        purchaseId: existing.id,
        checkoutSessionId: existing.checkout_session_id,
        status: existing.status,
        alreadyExists: true,
      });
    }

    const { data: purchaseId, error } = await supabase.rpc('create_sandbox_checkout', {
      p_user_id: user.id,
      p_sku: sku,
      p_idempotency_key: idempotencyKey,
    });
    if (error) throw error;
    if (!purchaseId) throw new ApiError('The sandbox checkout could not be created.', 500);

    const { data: purchase, error: purchaseError } = await supabase
      .from('purchases')
      .select('id,checkout_session_id,status')
      .eq('id', purchaseId)
      .eq('user_id', user.id)
      .single();
    if (purchaseError) throw purchaseError;
    return Response.json({
      purchaseId: purchase.id,
      checkoutSessionId: purchase.checkout_session_id,
      status: purchase.status,
      alreadyExists: false,
    }, { status: 201 });
  } catch (caught) {
    return apiErrorResponse(caught);
  }
}
