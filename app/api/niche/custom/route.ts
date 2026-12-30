import { getRequestUser, getServerSupabase } from '@/lib/server-supabase';
import { ApiError } from '@/lib/api-error';
import { buildTeaser, normalizeNicheConstraints, reportKeyFor } from '@/lib/server/niche-research';
import { nicheApiError, readNicheJson } from '@/lib/server/niche-api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const keyPattern = /^[A-Za-z0-9:_-]{8,200}$/;

/** Authenticated, rate-limited custom request using curated editorial fallback. */
export async function POST(request: Request) {
  try {
    const user = await getRequestUser(request);
    const body = await readNicheJson(request);
    const constraints = normalizeNicheConstraints(body.constraints ?? body);
    const customRequest = typeof body.customRequest === 'string' ? body.customRequest.trim() : '';
    if (!customRequest || customRequest.length > 1000) throw new ApiError('Describe the custom niche request in 1–1000 characters.', 400);
    const idempotencyKey = typeof body.idempotencyKey === 'string' ? body.idempotencyKey.trim() : '';
    if (idempotencyKey && !keyPattern.test(idempotencyKey)) throw new ApiError('A valid idempotency key is required.', 400);
    const reportKey = reportKeyFor(constraints, true, customRequest);
    const { data, error } = await getServerSupabase().rpc('create_niche_custom_request', {
      p_user_id: user.id,
      p_keyword: constraints.keyword,
      p_constraints: constraints,
      p_request: customRequest,
      p_report_key: reportKey,
      p_idempotency_key: idempotencyKey || null,
    });
    if (error) throw error;
    if (!data || typeof data !== 'object') throw new ApiError('The custom request could not be recorded.', 500);
    const record = data as Record<string, unknown>;
    const teaser = buildTeaser(constraints, { allowFallback: true, customRequest });
    const id = typeof record.id === 'string' ? record.id : null;
    return Response.json({
      ...teaser,
      customRequestId: id,
      customRequestStatus: {
        id,
        createdAt: typeof record.createdAt === 'string' ? record.createdAt : null,
        rateRemaining: typeof record.rateRemaining === 'number' ? record.rateRemaining : null,
        alreadyCreated: record.alreadyCreated === true,
      },
    }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (caught) {
    return nicheApiError(caught);
  }
}
