import { apiErrorResponse } from '@/lib/api-error';
import { getRequestUser, getServerSupabase } from '@/lib/server-supabase';
import { isOwnerUser } from '@/lib/server/owner-access';
import { aiProviderKeyStatus } from '@/lib/server/ai-provider-status';

/**
 * Owner-only provider key status for the admin AI controls. Returns boolean
 * "configured" flags only — never the key values, never masked prefixes.
 */
export async function GET(request: Request) {
  try {
    const user = await getRequestUser(request);
    const owner = await isOwnerUser(getServerSupabase(), user.id);
    if (!owner) return Response.json({ error: 'Owner access required.' }, { status: 403 });
    return Response.json(aiProviderKeyStatus());
  } catch (caught) {
    return apiErrorResponse(caught);
  }
}
