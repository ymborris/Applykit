import { ApiError, apiErrorResponse } from '@/lib/api-error';
import { getRequestUser, getServerSupabase } from '@/lib/server-supabase';
import { getPaymentRuntime } from '@/lib/server/payment-providers';
import { providerEventId, safeProviderPayload, uuidPattern } from '@/lib/server/payment-workflow';

export async function POST(request: Request) {
  try {
    const user = await getRequestUser(request);
    const runtime = getPaymentRuntime();
    if (runtime.transport !== 'mock' || runtime.mode !== 'sandbox') {
      throw new ApiError('Recurring subscription cancellation is not available for PayPal Orders API checkouts.', 409);
    }
    const body = await request.json().catch(() => ({})) as { subscriptionId?: string };
    const subscriptionId = body.subscriptionId?.trim() ?? '';
    if (!uuidPattern.test(subscriptionId)) throw new ApiError('A valid subscription ID is required.', 400);

    const supabase = getServerSupabase();
    const { data: subscription, error: subscriptionError } = await supabase
      .from('subscriptions')
      .select('id,user_id,purchase_id,provider,provider_subscription_id,pass_type,status,current_period_start,current_period_end,cancel_at_period_end')
      .eq('id', subscriptionId)
      .eq('user_id', user.id)
      .maybeSingle();
    if (subscriptionError) throw subscriptionError;
    if (!subscription) throw new ApiError('Subscription not found.', 404);
    if (subscription.provider !== runtime.recordProvider) {
      throw new ApiError('This subscription belongs to a different payment mode.', 409);
    }
    if (subscription.status === 'cancelled' || subscription.status === 'refunded') {
      return Response.json({ ok: true, alreadyCancelled: true });
    }
    if (!['active', 'trialing'].includes(subscription.status)) {
      throw new ApiError('This subscription is not active.', 409);
    }

    // Mock subscriptions never renew or charge automatically, so closing the
    // test entitlement is sufficient and no external cancellation is simulated.
    const { error } = await supabase.rpc('record_subscription_event', {
      p_user_id: user.id,
      p_provider: runtime.recordProvider,
      p_provider_event_id: providerEventId(runtime, subscriptionId, 'cancelled'),
      p_event_type: 'subscription.cancelled',
      p_provider_subscription_id: subscription.provider_subscription_id,
      p_status: 'cancelled',
      p_current_period_start: subscription.current_period_start,
      p_current_period_end: subscription.current_period_end,
      p_cancel_at_period_end: true,
      p_pass_type: subscription.pass_type,
      p_purchase_id: subscription.purchase_id,
      p_payload: safeProviderPayload({ event_type: 'subscription.cancelled', source: 'mock' }),
    });
    if (error) throw error;
    return Response.json({ ok: true });
  } catch (caught) {
    return apiErrorResponse(caught);
  }
}
