import { describe, expect, it } from 'vitest';
import { createImageBatchZip, normalizeCrop, normalizeImageRotation } from '@/lib/image-edit';

describe('image editing validation', () => {
  it('normalizes fractional crops to safe source pixel bounds', () => {
    expect(normalizeCrop({ x: 0.1, y: 0.2, width: 0.5, height: 0.25 }, 200, 100)).toEqual({ x: 20, y: 20, width: 100, height: 25 });
    expect(() => normalizeCrop({ x: 0.8, y: 0, width: 0.5, height: 0.5 }, 200, 100)).toThrow('inside');
    expect(() => normalizeCrop({ x: 0, y: 0, width: 0, height: 0.5 }, 200, 100)).toThrow('positive');
    expect(() => normalizeCrop({ x: 1, y: 0, width: 0.01, height: 0.5 }, 200, 100)).toThrow('inside');
    expect(() => normalizeCrop({ x: 0, y: 0, width: 0.5, height: 0.5 }, 200.5, 100)).toThrow('dimensions');
  });

  it('accepts only quarter-turn rotations', () => {
    expect(normalizeImageRotation(-90)).toBe(270);
    expect(normalizeImageRotation(450)).toBe(90);
    expect(() => normalizeImageRotation(45)).toThrow('multiple of 90');
  });

  it('rejects an empty batch before touching browser canvas APIs', async () => {
    await expect(createImageBatchZip([], { action: 'convert' })).rejects.toThrow('at least one');
  });
});
