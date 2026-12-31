import { describe, expect, it } from 'vitest';
import { createImageBatchZip, normalizeCrop, normalizeImageRotation, resizeCropBox, rotatedImageDimensions } from '@/lib/image-edit';

describe('image editing validation', () => {
  it('normalizes fractional crops to safe source pixel bounds', () => {
    expect(normalizeCrop({ x: 0.1, y: 0.2, width: 0.5, height: 0.25 }, 200, 100)).toEqual({ x: 20, y: 20, width: 100, height: 25 });
    expect(() => normalizeCrop({ x: 0.8, y: 0, width: 0.5, height: 0.5 }, 200, 100)).toThrow('inside');
    expect(() => normalizeCrop({ x: 0, y: 0, width: 0, height: 0.5 }, 200, 100)).toThrow('positive');
    expect(() => normalizeCrop({ x: 1, y: 0, width: 0.01, height: 0.5 }, 200, 100)).toThrow('inside');
    expect(() => normalizeCrop({ x: 0, y: 0, width: 0.5, height: 0.5 }, 200.5, 100)).toThrow('dimensions');
  });

  it('normalizes quarter turns and custom angles with bounded output dimensions', () => {
    expect(normalizeImageRotation(-90)).toBe(270);
    expect(normalizeImageRotation(450)).toBe(90);
    expect(normalizeImageRotation(45)).toBe(45);
    expect(normalizeImageRotation(-45)).toBe(315);
    expect(rotatedImageDimensions(100, 50, 90)).toEqual({ width: 50, height: 100 });
    expect(rotatedImageDimensions(100, 50, 45).width).toBeGreaterThan(100);
    expect(rotatedImageDimensions(100, 50, 45).height).toBeGreaterThan(50);
  });

  it('rejects an empty batch before touching browser canvas APIs', async () => {
    await expect(createImageBatchZip([], { action: 'convert' })).rejects.toThrow('at least one');
  });
});

describe('crop box resize handles (passport-style edge and corner resizing)', () => {
  const box = { x: 10, y: 10, width: 80, height: 80 };

  it('resizes from edges while anchoring the untouched edges', () => {
    expect(resizeCropBox(box, 'e', -20, 0)).toEqual({ x: 10, y: 10, width: 60, height: 80 });
    expect(resizeCropBox(box, 'w', 10, 0)).toEqual({ x: 20, y: 10, width: 70, height: 80 });
    expect(resizeCropBox(box, 's', 0, -30)).toEqual({ x: 10, y: 10, width: 80, height: 50 });
    expect(resizeCropBox(box, 'n', 0, -30)).toEqual({ x: 10, y: 0, width: 80, height: 90 });
  });

  it('resizes from corners on both axes at once', () => {
    expect(resizeCropBox(box, 'se', -30, -30)).toEqual({ x: 10, y: 10, width: 50, height: 50 });
    expect(resizeCropBox(box, 'nw', 10, 10)).toEqual({ x: 20, y: 20, width: 70, height: 70 });
  });

  it('clamps to the stage bounds and keeps a minimum size', () => {
    expect(resizeCropBox(box, 'e', 50, 0).width).toBe(90);
    expect(resizeCropBox(box, 'w', 200, 0)).toEqual({ x: 89, y: 10, width: 1, height: 80 });
    expect(resizeCropBox(box, 's', 0, 200).height).toBe(90);
  });

  it('keeps the locked aspect ratio anchored at the untouched corner', () => {
    const square = { ratio: 1, sourceWidth: 1000, sourceHeight: 1000 };
    expect(resizeCropBox(box, 'se', -30, -5, { aspect: square })).toEqual({ x: 10, y: 10, width: 50, height: 50 });
    expect(resizeCropBox(box, 'nw', -20, 0, { aspect: square })).toEqual({ x: 0, y: 0, width: 90, height: 90 });
  });

  it('fits the aspect ratio in source-pixel space for non-square images', () => {
    const wide = { ratio: 1, sourceWidth: 2000, sourceHeight: 1000 };
    expect(resizeCropBox(box, 'se', -30, 0, { aspect: wide })).toEqual({ x: 10, y: 10, width: 45, height: 90 });
    const tallRatio = { ratio: 2, sourceWidth: 1000, sourceHeight: 1000 };
    expect(resizeCropBox(box, 'n', 0, -30, { aspect: tallRatio })).toEqual({ x: 10, y: 45, width: 90, height: 45 });
  });
});
