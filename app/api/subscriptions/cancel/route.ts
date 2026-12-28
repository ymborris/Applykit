import { ApiError, apiErrorResponse } from '@/lib/api-error';
import { requireSandboxPayments } from '@/lib/payments';
import { getRequestUser, getServerSupabase } from '@/lib/server-supabase';

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: Request) {
  try {
    requireSandboxPayments();
    const user = await getRequestUser(request);
    const body = await request.json() as { subscriptionId?: string };
    const subscriptionId = body.subscriptionId?.trim() ?? '';
    if (!uuidPattern.test(subscriptionId)) throw new ApiError('A valid subscription ID is required.', 400);

    const supabase = getServerSupabase();
    const { data: subscription, error: subscriptionError } = await supabase
      .from('subscriptions')
      .select('id,user_id,purchase_id,provider,provider_subscription_id,pass_type,status,current_period_start,current_period_end')
      .eq('id', subscriptionId)
      .eq('user_id', user.id)
      .maybeSingle();
    if (subscriptionError) throw subscriptionError;
    if (!subscription) throw new ApiError('Subscription not found.', 404);
    if (subscription.provider !== 'sandbox') throw new ApiError('Cancellation must use the payment provider.', 409);
    if (subscription.status === 'cancelled' || subscription.status === 'refunded') {
      return Response.json({ ok: true, alreadyCancelled: true });
    }
    if (!['active', 'trialing'].includes(subscription.status)) {
      throw new ApiError('This subscription is not active.', 409);
    }

    const { error } = await supabase.rpc('record_subscription_event', {
      p_user_id: user.id,
      p_provider: 'sandbox',
      p_provider_event_id: `sandbox:${subscriptionId}:cancelled`,
      p_event_type: 'subscription.cancelled',
      p_provider_subscription_id: subscription.provider_subscription_id,
      p_status: 'cancelled',
      p_current_period_start: subscription.current_period_start,
      p_current_period_end: subscription.current_period_end,
      p_cancel_at_period_end: true,
      p_pass_type: subscription.pass_type,
      p_purchase_id: subscription.purchase_id,
      p_payload: { source: 'sandbox', action: 'cancel_subscription' },
    });
    if (error) throw error;
    return Response.json({ ok: true });
  } catch (caught) {
    return apiErrorResponse(caught);
  }
}
