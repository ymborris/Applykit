import { getServerSupabase } from '@/lib/server-supabase';

/**
 * Two-tier AI routing (invisible to visitors):
 *  - "free": the founder's own free-tier provider keys. No budget accounting;
 *    gated by the global ai_free_enabled switch plus the per-unit free_status.
 *  - "reserve": the measured-cost/budget system (spike-gated). Used when the
 *    free tier is off for the unit, or automatically on free-path provider
 *    failure (quota exhaustion). Master switch: ai_reserve_enabled.
 * When neither tier is available the deterministic fallback stays honest.
 */
export type AiTier = 'free' | 'reserve' | 'none';

export type AiTierFlags = {
  freeEnabled: boolean;
  reserveEnabled: boolean;
  /** unit -> free tier enabled (free_status === 'active') */
  freeUnits: Record<string, boolean>;
  /** unit -> reserve tier enabled (status === 'active') */
  reserveUnits: Record<string, boolean>;
};

/** Pure tier decision, shared by every AI route and unit-tested. */
export function decideAiTier(flags: AiTierFlags, unit: string): AiTier {
  if (flags.freeEnabled && flags.freeUnits[unit]) return 'free';
  if (flags.reserveEnabled && flags.reserveUnits[unit]) return 'reserve';
  return 'none';
}

type CacheEntry = { at: number; flags: AiTierFlags };
let cache: CacheEntry | null = null;
const CACHE_MS = 45_000;

export async function getAiTierFlags(): Promise<AiTierFlags> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.flags;
  const flags: AiTierFlags = { freeEnabled: false, reserveEnabled: false, freeUnits: {}, reserveUnits: {} };
  try {
    const supabase = getServerSupabase();
    const [settingsResult, controlsResult] = await Promise.all([
      supabase.from('site_settings').select('key,value').in('key', ['ai_free_enabled', 'ai_reserve_enabled']),
      supabase.from('provider_unit_controls').select('unit,status,free_status'),
    ]);
    for (const row of (settingsResult.data ?? []) as Array<{ key: string; value: string }>) {
      if (row.key === 'ai_free_enabled') flags.freeEnabled = row.value === 'true';
      if (row.key === 'ai_reserve_enabled') flags.reserveEnabled = row.value === 'true';
    }
    for (const row of (controlsResult.data ?? []) as Array<{ unit: string; status: string; free_status: string }>) {
      flags.freeUnits[row.unit] = row.free_status === 'active';
      flags.reserveUnits[row.unit] = row.status === 'active';
    }
  } catch {
    // Unreachable database: both tiers off, routes answer honestly.
  }
  cache = { at: Date.now(), flags };
  return flags;
}
