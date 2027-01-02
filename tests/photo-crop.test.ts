import { describe, expect, it } from 'vitest';
import {
  centeredPhotoCrop,
  fitPhotoCropToAspect,
  normalizePhotoCrop,
  planAutomaticPhotoCrop,
  validatePhotoOutput,
} from '@/lib/photo-crop';
import { photoSpecBySlug } from '@/lib/photo-specs';

function usSpec() {
  const spec = photoSpecBySlug('us-nonimmigrant-visa');
  if (!spec) throw new Error('Missing US test spec');
  return spec;
}

describe('passport crop geometry', () => {
  it('normalizes a fractional crop to whole source pixels', () => {
    expect(normalizePhotoCrop({ x: 0.1, y: 0.2, width: 0.5, height: 0.4 }, 1000, 800)).toEqual({
      x: 0.1, y: 0.2, width: 0.5, height: 0.4,
    });
    expect(() => normalizePhotoCrop({ x: 0.8, y: 0, width: 0.3, height: 0.5 }, 1000, 800)).toThrow(/inside the image/);
    expect(() => normalizePhotoCrop({ x: Number.NaN, y: 0, width: 0.5, height: 0.5 }, 1000, 800)).toThrow(/must be numbers/);
  });

  it('fits a manual rectangle to a square without stretching or leaving the source', () => {
    const crop = fitPhotoCropToAspect({ x: 0.1, y: 0.1, width: 0.8, height: 0.8 }, 1000, 500, 1);
    expect(crop.x).toBeCloseTo(0.3);
    expect(crop.y).toBeCloseTo(0.1);
    expect(crop.width).toBeCloseTo(0.4);
    expect(crop.height).toBeCloseTo(0.8);
    expect(centeredPhotoCrop(1000, 500, 1)).toEqual(crop);
  });

  it('plans automatic placement from explicit reviewed landmarks', () => {
    const plan = planAutomaticPhotoCrop(1000, 1000, {
      headTop: 100, chin: 500, eye: 350, centerX: 500,
    }, usSpec());
    expect(plan.output).toEqual({ width: 600, height: 600 });
    expect(plan.headHeightPercent).toBeCloseTo(59.5);
    expect(plan.eyeLinePercentFromBottom).toBeCloseTo(62.5);
    expect(plan.crop.x).toBeGreaterThanOrEqual(0);
    expect(plan.crop.y).toBeGreaterThanOrEqual(0);
    expect(plan.crop.x + plan.crop.width).toBeLessThanOrEqual(1);
    expect(plan.crop.y + plan.crop.height).toBeLessThanOrEqual(1);
  });

  it('fails closed when the estimated head has insufficient margin', () => {
    expect(() => planAutomaticPhotoCrop(1000, 1000, {
      headTop: 0, chin: 100, eye: 50, centerX: 10,
    }, usSpec())).toThrow(/not enough room|outside the source/);
  });
});

describe('passport numeric output checks', () => {
  it('accepts an in-range JPEG with an explicit byte check', () => {
    const result = validatePhotoOutput(usSpec(), { width: 600, height: 600, byteSize: 100_000, type: 'image/jpeg' });
    expect(result.errors).toEqual([]);
    expect(result.checks).toEqual(expect.arrayContaining([
      'Dimensions 600 × 600 px are within the verified limits',
      'Aspect ratio 1:1 is preserved',
      'File format image/jpeg is accepted',
      'File size 100000 bytes is no more than 240000 bytes',
    ]));
    expect(result.warnings.join(' ')).toContain('compression ratio cannot be verified');
  });

  it('rejects non-square, oversized, and incorrectly encoded output', () => {
    const result = validatePhotoOutput(usSpec(), { width: 600, height: 900, byteSize: 240_001, type: 'image/png' });
    expect(result.errors.join(' ')).toContain('1:1 aspect ratio');
    expect(result.errors.join(' ')).toContain('above the verified 240000-byte ceiling');
    expect(result.errors.join(' ')).toContain('Expected image/jpeg');
  });

  it('treats a reference-only record as tool-croppable with an information note, not a block', () => {
    const canada = photoSpecBySlug('canada-passport-online');
    if (!canada) throw new Error('Missing Canada test spec');
    const result = validatePhotoOutput(canada, { width: 1200, height: 1800, byteSize: 1000, type: 'image/jpeg' });
    expect(result.errors).toEqual([]);
    expect(result.warnings.join(' ')).toContain('official-requirements reference');
    expect(result.checks.join(' ')).toContain('published preset');
  });
});
