import { ApiError } from '@/lib/api-error';
import { getRequestUser, getServerSupabase } from '@/lib/server-supabase';
import { buildReportSet, normalizeNicheConstraints, reportKeyFor } from '@/lib/server/niche-research';
import { enrichNicheInterestPayload } from '@/lib/server/niche-interest';
import { nicheApiError, readNicheJson } from '@/lib/server/niche-api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const keyPattern = /^[A-Za-z0-9:_-]{8,200}$/;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: Request) {
  try {
    const user = await getRequestUser(request);
    const body = await readNicheJson(request);
    const constraints = normalizeNicheConstraints(body.constraints ?? body);
    const fallback = body.fallback === true;
    const customRequest = typeof body.customRequest === 'string' ? body.customRequest.trim() : '';
    if (customRequest.length > 1000) throw new ApiError('The custom request is too long.', 400);
    if (fallback && !customRequest) throw new ApiError('Run the authenticated custom request before unlocking this fallback.', 409);
    const customRequestId = typeof body.customRequestId === 'string' ? body.customRequestId : '';
    if (!fallback && (customRequest || customRequestId)) {
      throw new ApiError('A custom brief is only valid through the authorized editorial fallback.', 400);
    }
    if (fallback && !uuidPattern.test(customRequestId)) throw new ApiError('A valid custom request ID is required.', 400);
    const reportKey = typeof body.reportKey === 'string' ? body.reportKey : '';
    if (reportKey !== reportKeyFor(constraints, fallback, customRequest)) throw new ApiError('The report key does not match these constraints.', 400);
    const idempotencyKey = typeof body.idempotencyKey === 'string' ? body.idempotencyKey.trim() : '';
    if (!keyPattern.test(idempotencyKey)) throw new ApiError('A valid idempotency key is required.', 400);
    const action = typeof body.action === 'string' ? body.action : 'unlock';
    if (action !== 'quote' && action !== 'unlock') throw new ApiError('Unsupported Launch Report action.', 400);
    const report = buildReportSet(constraints, { allowFallback: fallback, customRequest: customRequest || undefined });
    if (!report) throw new ApiError('No curated Launch Report is available for this keyword.', 400);

    // The browser never sends a full report. The server generates it from the
    // curated catalog. The RPC atomically reuses the existing download ledger,
    // checks custom-request authorization, creates the report, and charges once.
    const supabase = getServerSupabase();
    const input = { ...constraints, customRequest: customRequest || null };
    const { data, error } = action === 'quote'
      ? await supabase.rpc('quote_niche_launch_reports', {
        p_user_id: user.id,
        p_report_key: reportKey,
        p_input: input,
        p_report: report,
        p_custom_request_id: fallback ? customRequestId : null,
      })
      : await supabase.rpc('unlock_niche_launch_reports', {
        p_user_id: user.id,
        p_report_key: reportKey,
        p_idempotency_key: idempotencyKey,
        p_input: input,
        p_report: report,
        p_custom_request_id: fallback ? customRequestId : null,
      });
    if (error) throw error;
    if (!data) throw new ApiError('The unlock could not be completed.', 500);
    const enriched = await enrichNicheInterestPayload(data);
    return Response.json(enriched, { headers: { 'Cache-Control': 'no-store' } });
  } catch (caught) {
    return nicheApiError(caught);
  }
}
