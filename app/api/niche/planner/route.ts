import { ApiError } from '@/lib/api-error';
import { sanitizePlanner } from '@/lib/niche-planner';
import { getRequestUser, getServerSupabase } from '@/lib/server-supabase';
import { nicheApiError, readNicheJson } from '@/lib/server/niche-api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function PUT(request: Request) {
  try {
    const user = await getRequestUser(request);
    const body = await readNicheJson(request);
    const reportKey = typeof body.reportKey === 'string' ? body.reportKey : '';
    const nicheId = typeof body.nicheId === 'string' ? body.nicheId : '';
    if (!/^[a-f0-9]{32,64}$/.test(reportKey)) throw new ApiError('A valid report key is required.', 400);
    if (!/^[a-z0-9-]{1,100}$/.test(nicheId)) throw new ApiError('A valid niche ID is required.', 400);
    const planner = sanitizePlanner(body.planner);
    const { data, error } = await getServerSupabase().rpc('save_niche_planner', {
      p_user_id: user.id,
      p_report_key: reportKey,
      p_niche_id: nicheId,
      p_planner: planner,
    });
    if (error) throw error;
    if (!data) throw new ApiError('Planner progress could not be saved.', 500);
    return Response.json(data, { headers: { 'Cache-Control': 'no-store' } });
  } catch (caught) {
    return nicheApiError(caught);
  }
}
