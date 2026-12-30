import { buildTeaser, normalizeNicheConstraints } from '@/lib/server/niche-research';
import { nicheApiError, readNicheJson } from '@/lib/server/niche-api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Public, deterministic curated teaser. No market-data provider is called. */
export async function POST(request: Request) {
  try {
    const body = await readNicheJson(request);
    const constraints = normalizeNicheConstraints(body.constraints ?? body);
    const teaser = buildTeaser(constraints);
    return Response.json(teaser, { headers: { 'Cache-Control': 'no-store' } });
  } catch (caught) {
    return nicheApiError(caught);
  }
}
