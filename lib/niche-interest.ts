import type { EvidenceBadge } from '@/lib/niche-types';

/**
 * Privacy threshold for first-party interest counters. Aggregates are shown
 * only at n >= 20, labelled with the sample size and count date; below the
 * threshold the UI hides the panel entirely. No demand number is ever
 * fabricated to fill this field.
 */
export const NICHE_INTEREST_THRESHOLD = 20;

export type NicheInterest = {
  badge: EvidenceBadge;
  /** Aggregate event count; null until sampleSize reaches the threshold. */
  value: number | null;
  sampleSize: number;
  searches: number;
  saves: number;
  unlocks: number;
  countedAt: string | null;
  note: string;
};

export const NICHE_INTEREST_NOTE =
  'Real first-party ApplyKit events attributed to this niche: report unlocks, saved planner progress, and custom research requests. Counts display only at n≥20; smaller samples stay private.';

export function emptyNicheInterest(): NicheInterest {
  return { badge: 'ApplyKit user interest', value: null, sampleSize: 0, searches: 0, saves: 0, unlocks: 0, countedAt: null, note: NICHE_INTEREST_NOTE };
}

export function finalizeNicheInterest(counts: { searches: number; saves: number; unlocks: number }, countedAt: string | null): NicheInterest {
  const sampleSize = counts.searches + counts.saves + counts.unlocks;
  return {
    badge: 'ApplyKit user interest',
    value: countedAt && sampleSize >= NICHE_INTEREST_THRESHOLD ? sampleSize : null,
    sampleSize,
    ...counts,
    countedAt,
    note: NICHE_INTEREST_NOTE,
  };
}

/** True only when the panel may render (threshold met with a dated count). */
export function nicheInterestVisible(interest: NicheInterest | undefined | null): boolean {
  return Boolean(interest
    && typeof interest.value === 'number'
    && interest.value >= NICHE_INTEREST_THRESHOLD
    && typeof interest.countedAt === 'string'
    && interest.countedAt.length >= 8);
}
