import { ApiError } from '@/lib/api-error';
import { getRequestUser, getServerSupabase } from '@/lib/server-supabase';
import { createLaunchPackPdf } from '@/lib/niche-pdf';
import type { NicheReportSet, SavedPlanner } from '@/lib/niche-types';
import { nicheApiError } from '@/lib/server/niche-api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Export only a database-backed report owned by the authenticated account. */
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
    if (!data || typeof data !== 'object') throw new ApiError('This Launch Report is locked or is not available to your account.', 409);
    const payload = data as { report?: NicheReportSet; planners?: SavedPlanner[] };
    if (!payload.report || !Array.isArray(payload.report.niches) || payload.report.niches.length !== 3) {
      throw new ApiError('The saved Launch Report is incomplete.', 409);
    }
    const pdf = await createLaunchPackPdf(payload.report, payload.planners ?? []);
    return new Response(pdf, {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="applykit-launch-pack-${reportKey.slice(0, 8)}.pdf"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (caught) {
    return nicheApiError(caught);
  }
}
