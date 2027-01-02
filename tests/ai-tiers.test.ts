import { describe, expect, it } from 'vitest';
import { decideAiTier, type AiTierFlags } from '@/lib/server/ai-tiers';
import { pickBestDiscount } from '@/lib/server/promotions';

const FLAGS: AiTierFlags = {
  freeEnabled: true,
  reserveEnabled: true,
  freeUnits: { paraphraser: true, 'ai-essay': false },
  reserveUnits: { paraphraser: false, 'ai-essay': true },
};

describe('two-tier AI routing (invisible to visitors)', () => {
  it('prefers the free tier when the founder enables it for a unit', () => {
    expect(decideAiTier(FLAGS, 'paraphraser')).toBe('free');
  });

  it('falls back to the reserve when the free tier is off for the unit', () => {
    expect(decideAiTier(FLAGS, 'ai-essay')).toBe('reserve');
  });

  it('answers none when neither tier covers the unit', () => {
    expect(decideAiTier(FLAGS, 'translate_block')).toBe('none');
    expect(decideAiTier({ ...FLAGS, freeEnabled: false, reserveEnabled: false }, 'ai-essay')).toBe('none');
  });

  it('honours the master switches independently', () => {
    expect(decideAiTier({ ...FLAGS, freeEnabled: false }, 'paraphraser')).toBe('none');
    expect(decideAiTier({ ...FLAGS, reserveUnits: { paraphraser: true } }, 'paraphraser')).toBe('free');
  });
});

describe('promotion discount selection (display and checkout must agree)', () => {
  const now = Date.parse('2026-12-31T12:00:00Z');

  it('picks the best active discount inside its window', () => {
    const rows = [
      { kind: 'discount', percent: 10, active: true, ends_at: '2027-01-31T00:00:00Z' },
      { kind: 'discount', percent: 25, active: true, ends_at: null },
      { kind: 'banner', percent: 0, active: true, ends_at: null },
    ];
    expect(pickBestDiscount(rows, 0, now)).toBe(25);
  });

  it('ignores expired, inactive, and banner rows', () => {
    const rows = [
      { kind: 'discount', percent: 40, active: true, ends_at: '2026-12-01T00:00:00Z' },
      { kind: 'discount', percent: 30, active: false, ends_at: null },
      { kind: 'banner', percent: 50, active: true, ends_at: null },
    ];
    expect(pickBestDiscount(rows, 0, now)).toBe(0);
  });

  it('keeps the legacy setting as a floor when promotions are lower', () => {
    expect(pickBestDiscount([{ kind: 'discount', percent: 5, active: true, ends_at: null }], 15, now)).toBe(15);
    expect(pickBestDiscount([], 15, now)).toBe(15);
  });

  it('caps the result at 50 percent', () => {
    expect(pickBestDiscount([{ kind: 'discount', percent: 50, active: true, ends_at: null }], 50, now)).toBe(50);
  });
});
