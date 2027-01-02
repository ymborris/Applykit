import { getServerSupabase } from '@/lib/server-supabase';
import { emptyNicheInterest, finalizeNicheInterest, type NicheInterest } from '@/lib/niche-interest';

type CardCounts = { searches: number; saves: number; unlocks: number };

type StoredReportBody = { reportKey?: unknown; niches?: Array<{ id?: unknown } | undefined> | null };

/**
 * Aggregates REAL first-party ApplyKit events per niche card id from the
 * ApplyKit database only:
 *  - saves   → niche_planner_progress.niche_id (stored per card id);
 *  - unlocks → niche_launch_reports.report jsonb, attributed to every niche
 *    card featured in that stored report body;
 *  - searches→ niche_custom_requests.report_key resolved through the same
 *    stored report bodies (unresolvable keys are skipped, never guessed).
 * Any database failure returns an empty snapshot: the panel stays hidden and
 * no demand figure is invented.
 */
export async function loadNicheInterestByCard(): Promise<Map<string, NicheInterest>> {
  const countedAt = new Date().toISOString().slice(0, 10);
  const counts = new Map<string, CardCounts>();
  const bump = (id: unknown, key: keyof CardCounts) => {
    if (typeof id !== 'string' || !id) return;
    const current = counts.get(id) ?? { searches: 0, saves: 0, unlocks: 0 };
    current[key] += 1;
    counts.set(id, current);
  };
  try {
    const supabase = getServerSupabase();
    const [progress, reports, requests] = await Promise.all([
      supabase.from('niche_planner_progress').select('niche_id'),
      supabase.from('niche_launch_reports').select('report'),
      supabase.from('niche_custom_requests').select('report_key'),
    ]);
    const reportKeysToCards = new Map<string, string[]>();
    if (!reports.error && Array.isArray(reports.data)) {
      for (const row of reports.data) {
        const body = (row as { report?: StoredReportBody | null } | null)?.report ?? null;
        const ids = Array.isArray(body?.niches)
          ? body.niches.map((niche) => (niche && typeof niche.id === 'string' ? niche.id : '')).filter(Boolean)
          : [];
        if (typeof body?.reportKey === 'string') reportKeysToCards.set(body.reportKey, ids);
        for (const id of ids) bump(id, 'unlocks');
      }
    }
    if (!progress.error && Array.isArray(progress.data)) {
      for (const row of progress.data) bump((row as { niche_id?: unknown } | null)?.niche_id, 'saves');
    }
    if (!requests.error && Array.isArray(requests.data)) {
      for (const row of requests.data) {
        const key = (row as { report_key?: unknown } | null)?.report_key;
        const ids = typeof key === 'string' ? reportKeysToCards.get(key) : undefined;
        for (const id of ids ?? []) bump(id, 'searches');
      }
    }
  } catch {
    return new Map();
  }
  const snapshot = new Map<string, NicheInterest>();
  for (const [id, value] of counts) snapshot.set(id, finalizeNicheInterest(value, countedAt));
  return snapshot;
}

/** Adds real counters where a card id is present; other entries pass through. */
export async function applyNicheInterest<T extends { id?: unknown; interest?: NicheInterest }>(niches: T[]): Promise<T[]> {
  const snapshot = await loadNicheInterestByCard();
  if (!snapshot.size) return niches;
  return niches.map((niche) => {
    if (!niche || typeof niche !== 'object' || typeof (niche as { id?: unknown }).id !== 'string') return niche;
    const enriched = snapshot.get((niche as { id: string }).id);
    return enriched ? { ...niche, interest: enriched } : { ...niche, interest: emptyNicheInterest() };
  });
}

/**
 * Enriches an API response payload in place-safe copy: either the payload has
 * a top-level niches array or nests one under `report`. Unknown shapes return
 * unchanged.
 */
export async function enrichNicheInterestPayload<T>(payload: T): Promise<T> {
  if (!payload || typeof payload !== 'object') return payload;
  const source = payload as Record<string, unknown>;
  if (Array.isArray(source.niches)) {
    return { ...source, niches: await applyNicheInterest(source.niches as Array<{ id?: unknown; interest?: NicheInterest }>) } as T;
  }
  const report = source.report;
  if (report && typeof report === 'object' && Array.isArray((report as Record<string, unknown>).niches)) {
    const nested = report as Record<string, unknown>;
    return {
      ...source,
      report: { ...nested, niches: await applyNicheInterest(nested.niches as Array<{ id?: unknown; interest?: NicheInterest }>) },
    } as T;
  }
  return payload;
}
