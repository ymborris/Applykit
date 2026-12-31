import { describe, expect, it } from 'vitest';
import { applyDiscountPercent } from '@/lib/pricing';
import { distinctiveQueries } from '@/lib/ai-shared';

describe('promotional discount math (display + checkout must agree)', () => {
  it('applies founder-set whole percentages between 1 and 50', () => {
    expect(applyDiscountPercent(4.99, 20)).toBe(3.99);
    expect(applyDiscountPercent(24.99, 50)).toBe(12.5);
    expect(applyDiscountPercent(2.99, 10)).toBe(2.69);
  });

  it('ignores invalid, fractional, or out-of-range percentages', () => {
    expect(applyDiscountPercent(4.99, 0)).toBe(4.99);
    expect(applyDiscountPercent(4.99, -5)).toBe(4.99);
    expect(applyDiscountPercent(4.99, 51)).toBe(4.99);
    expect(applyDiscountPercent(4.99, 12.5)).toBe(4.99);
    expect(applyDiscountPercent(4.99, Number.NaN)).toBe(4.99);
  });

  it('never returns zero for a positive catalog price', () => {
    expect(applyDiscountPercent(0.01, 50)).toBe(0.01);
  });
});

describe('AI plagiarism peek query extraction', () => {
  it('prefers long content-word sentences and quotes them', () => {
    const text = 'Short. The committee reviewed the submitted documentation twice. '
      + 'Renewable energy adoption in coastal communities depends on infrastructure funding and long-term policy stability across multiple government administrations. '
      + 'Another sentence with fewer content words that is long enough but mostly filler the of and to in it was for on are as with this.';
    const queries = distinctiveQueries(text, 2);
    expect(queries.length).toBe(2);
    expect(queries[0].startsWith('"')).toBe(true);
    expect(queries[0].toLowerCase()).toContain('renewable energy');
  });

  it('returns at most the requested limit and skips short sentences', () => {
    expect(distinctiveQueries('Too short. Still too short.')).toEqual([]);
    expect(distinctiveQueries('x'.repeat(60) + '. ' + 'y'.repeat(60) + '.').length).toBeLessThanOrEqual(2);
  });
});
