import { buildTeaser, normalizeNicheConstraints } from '@/lib/server/niche-research';
import { enrichNicheInterestPayload } from '@/lib/server/niche-interest';
import { nicheApiError, readNicheJson } from '@/lib/server/niche-api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Public, deterministic curated teaser. No market-data provider is called. */
export async function POST(request: Request) {
  try {
    const body = await readNicheJson(request);
    const constraints = normalizeNicheConstraints(body.constraints ?? body);
    const teaser = buildTeaser(constraints);
    // Real first-party counters where the database can attribute them; below
    // the n≥20 threshold every card keeps an empty interest panel (hidden).
    const enriched = await enrichNicheInterestPayload(teaser);
    return Response.json(enriched, { headers: { 'Cache-Control': 'no-store' } });
  } catch (caught) {
    return nicheApiError(caught);
  }
}
