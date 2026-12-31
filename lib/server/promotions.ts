import { getServerSupabase } from '@/lib/server-supabase';

/**
 * Promotions (discount codes and banners) with a finite day window or
 * infinite. Written only by the founder through the admin RPCs; reads are
 * cached briefly so page renders can afford a lookup. The checkout RPC
 * independently re-derives the discount with the same GREATEST rule, so the
 * display can never disagree with what PayPal is charged.
 */
export type PromotionRow = {
  id: string;
  kind: 'discount' | 'banner';
  label: string;
  percent: number;
  days: number | null;
  ends_at: string | null;
  active: boolean;
  created_at: string;
};

/** Pure selection rule shared with the checkout RPC: best active discount, with the legacy setting as a floor. */
export function pickBestDiscount(
  rows: Array<{ kind: string; percent: number; active: boolean; ends_at: string | null }>,
  legacyPercent: number,
  nowMs: number = Date.now(),
): number {
  let best = 0;
  for (const row of rows) {
    if (row.kind !== 'discount' || !row.active) continue;
    if (row.ends_at && new Date(row.ends_at).getTime() <= nowMs) continue;
    const percent = Number(row.percent);
    if (Number.isFinite(percent) && percent > best && percent <= 50) best = percent;
  }
  const legacy = Number(legacyPercent);
  if (Number.isFinite(legacy) && legacy > best && legacy > 0 && legacy <= 50) best = legacy;
  return best;
}

export function isActivePromotion(row: PromotionRow, nowMs: number = Date.now()): boolean {
  if (!row.active) return false;
  if (row.ends_at && new Date(row.ends_at).getTime() <= nowMs) return false;
  return true;
}

type CacheEntry = { at: number; rows: PromotionRow[] };
let cache: CacheEntry | null = null;
const CACHE_MS = 45_000;

export async function getAllPromotions(): Promise<PromotionRow[]> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.rows;
  let rows: PromotionRow[] = [];
  try {
    const supabase = getServerSupabase();
    const { data, error } = await supabase.from('promotions').select('*').order('created_at', { ascending: false });
    if (!error && Array.isArray(data)) rows = data as PromotionRow[];
  } catch {
    rows = [];
  }
  cache = { at: Date.now(), rows };
  return rows;
}

export async function getActiveDiscountPercent(nowMs: number = Date.now()): Promise<number> {
  let legacy = 0;
  try {
    const supabase = getServerSupabase();
    const { data } = await supabase.from('site_settings').select('value').eq('key', 'discount_percent').maybeSingle();
    legacy = Number((data as { value?: string } | null)?.value ?? 0);
  } catch {
    legacy = 0;
  }
  return pickBestDiscount(await getAllPromotions(), legacy, nowMs);
}

export async function getActiveBanner(nowMs: number = Date.now()): Promise<string> {
  const rows = await getAllPromotions();
  const banner = rows.find((row) => row.kind === 'banner' && isActivePromotion(row, nowMs));
  return banner?.label ?? '';
}
