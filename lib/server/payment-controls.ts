import type { SupabaseClient } from '@supabase/supabase-js';
import { ApiError } from '@/lib/api-error';

export type PlatformPaymentControls = {
  front_end_payments_enabled: boolean;
  credits_enabled: boolean;
  netlify_monitoring_enabled: boolean;
  updated_at: string | null;
  updated_by: string | null;
};

/**
 * Read the owner-controlled front-end switches with the service-role client.
 * The table is intentionally not writable by browsers; missing configuration
 * fails closed rather than silently enabling a new charge.
 */
export async function getPlatformPaymentControls(
  supabase: SupabaseClient,
): Promise<PlatformPaymentControls> {
  const { data, error } = await supabase
    .from('admin_platform_controls')
    .select('front_end_payments_enabled,credits_enabled,netlify_monitoring_enabled,updated_at,updated_by')
    .eq('id', true)
    .maybeSingle();
  if (error) {
    throw new ApiError('Payment controls are not available. Apply the ApplyKit admin operations migration before checkout.', 503);
  }
  if (!data) {
    throw new ApiError('Payment controls are not configured. Apply the ApplyKit admin operations migration before checkout.', 503);
  }
  return data as PlatformPaymentControls;
}

/** Block new front-end checkout creation, not verified capture/refund recovery. */
export async function assertPlatformPaymentControls(
  supabase: SupabaseClient,
  creditPurchase = false,
): Promise<PlatformPaymentControls> {
  const controls = await getPlatformPaymentControls(supabase);
  if (!controls.front_end_payments_enabled) {
    throw new ApiError('Front-end payments are disabled by the ApplyKit owner. Existing purchases can still be reconciled.', 503);
  }
  if (creditPurchase && !controls.credits_enabled) {
    throw new ApiError('Credit purchases are disabled by the ApplyKit owner. Pass checkout and existing purchase reconciliation are separate.', 503);
  }
  return controls;
}
