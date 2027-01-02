import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Resolve owner status from the database, never from a balance or UI label.
 * A missing policy RPC fails closed to the ordinary user path so older
 * deployments remain usable until the additive migration is applied.
 */
export async function isOwnerUser(supabase: SupabaseClient, userId: string): Promise<boolean> {
  try {
    const result = await supabase.rpc('is_owner_user', { p_user_id: userId });
    return !result?.error && result?.data === true;
  } catch {
    return false;
  }
}
