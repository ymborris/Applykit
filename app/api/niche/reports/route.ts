import { ApiError } from '@/lib/api-error';
import { getRequestUser, getServerSupabase } from '@/lib/server-supabase';
import { enrichNicheInterestPayload } from '@/lib/server/niche-interest';
import { nicheApiError } from '@/lib/server/niche-api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const user = await getRequestUser(request);
    const reportKey = new URL(request.url).searchParams.get('reportKey') ?? '';
    if (!/^[a-f0-9]{32,64}$/.test(reportKey)) throw new ApiError('A valid report key is required.', 400);
    const { data, error } = await getServerSupabase().rpc('get_niche_launch_report', {
      p_user_id: user.id,
      p_report_key: reportKey,
    });
    if (error) throw error;
    if (!data) throw new ApiError('This Launch Report is locked or is not available to your account.', 409);
    const enriched = await enrichNicheInterestPayload(data);
    return Response.json(enriched, { headers: { 'Cache-Control': 'no-store' } });
  } catch (caught) {
    return nicheApiError(caught);
  }
}
