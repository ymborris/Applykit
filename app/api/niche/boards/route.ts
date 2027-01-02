import { getRequestUser, getServerSupabase } from '@/lib/server-supabase';
import type { NicheBoardSummary, NicheReportSet } from '@/lib/niche-types';
import { nicheApiError } from '@/lib/server/niche-api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Account-owned saved board metadata; full reports require the report endpoint. */
export async function GET(request: Request) {
  try {
    const user = await getRequestUser(request);
    const { data, error } = await getServerSupabase()
      .from('niche_launch_reports')
      .select('report_key,report,updated_at')
      .eq('user_id', user.id)
      .order('updated_at', { ascending: false });
    if (error) throw error;
    const boards: NicheBoardSummary[] = (data ?? []).map((row) => {
      const report = row.report as NicheReportSet | null;
      const first = report?.niches?.[0];
      return {
        reportKey: String(row.report_key),
        title: first?.title ?? 'Saved Launch Report',
        audience: first?.audience ?? '',
        nicheCount: Array.isArray(report?.niches) ? report.niches.length : 0,
        updatedAt: String(row.updated_at),
      };
    });
    return Response.json({ boards }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (caught) {
    return nicheApiError(caught);
  }
}
