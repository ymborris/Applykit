import { describe, expect, it } from 'vitest';
import {
  connectedComponents,
  deduplicateVisualRegions,
  layoutOcrText,
  mergeNearbyRegions,
  normalizeOcrBlocks,
  regionsFromForeground,
  type OcrLine,
  type VisualRegion,
} from '@/lib/ocr-layout';

describe('OCR layout normalization', () => {
  it('retains nested word geometry, confidence, and actual page dimensions', () => {
    const result = normalizeOcrBlocks([{
      text: 'Heading',
      confidence: 91,
      bbox: { x0: 10, y0: 10, x1: 200, y1: 50 },
      paragraphs: [{
        text: 'Heading',
        confidence: 91,
        bbox: { x0: 10, y0: 10, x1: 200, y1: 50 },
        lines: [{
          text: 'Heading',
          confidence: 91,
          bbox: { x0: 10, y0: 10, x1: 200, y1: 50 },
          words: [{ text: 'Heading', confidence: 91, bbox: { x0: 10, y0: 10, x1: 200, y1: 50 } }],
        }],
      }],
    }], 2, { width: 800, height: 1000 });
    expect(result.pageWidth).toBe(800);
    expect(result.pageHeight).toBe(1000);
    expect(result.blocks[0].pageNumber).toBe(2);
    expect(result.lines[0].words[0].bbox).toEqual({ x0: 10, y0: 10, x1: 200, y1: 50 });
    expect(result.lines[0].kind).toBe('heading');
  });

  it('falls back to word text and average confidence without inventing empty regions', () => {
    const result = normalizeOcrBlocks([{
      bbox: { x0: 0, y0: 0, x1: 100, y1: 30 },
      paragraphs: [{ bbox: { x0: 0, y0: 0, x1: 100, y1: 30 }, lines: [{
        bbox: { x0: 0, y0: 0, x1: 100, y1: 30 },
        words: [
          { text: 'Hello', confidence: 80, bbox: { x0: 0, y0: 0, x1: 40, y1: 20 } },
          { text: 'world', confidence: 100, bbox: { x0: 45, y0: 0, x1: 100, y1: 20 } },
        ],
      }] }],
    }]);
    expect(result.lines[0].text).toBe('Hello world');
    expect(result.lines[0].confidence).toBe(90);
    expect(normalizeOcrBlocks(null).blocks).toEqual([]);
  });
  it('joins scattered words on a row and reads separated columns in order', () => {
    const line = (text: string, x0: number, y0: number, x1: number, y1: number): OcrLine => ({
      text, confidence: 90, bbox: { x0, y0, x1, y1 }, words: [], kind: 'text',
    });
    expect(layoutOcrText([line('world', 50, 0, 90, 20), line('Hello', 0, 0, 40, 20)], 100, 100)).toBe('Hello world');
    const columns = layoutOcrText([
      line('Right top', 110, 0, 190, 20), line('Left bottom', 0, 60, 80, 80),
      line('Right bottom', 110, 60, 190, 80), line('Left top', 0, 0, 80, 20),
    ], 200, 120);
    expect(columns.split('\n').filter(Boolean)).toEqual(['Left top', 'Left bottom', 'Right top', 'Right bottom']);
  });
});

describe('visual region helpers', () => {
  it('finds and merges connected components into reviewable regions', () => {
    const foreground = new Uint8Array(20 * 20);
    for (const [x, y] of [[2, 2], [3, 2], [2, 3], [15, 15], [16, 15], [15, 16], [16, 16]]) foreground[y * 20 + x] = 1;
    const components = connectedComponents(20, 20, foreground, { minArea: 2 });
    expect(components).toHaveLength(2);
    const regions = regionsFromForeground(20, 20, foreground, 1, { minArea: 2, horizontalGap: 2, verticalGap: 2 });
    expect(regions.length).toBeGreaterThan(0);
    expect(regions.every((region) => region.pageNumber === 1 && region.included)).toBe(true);
  });

  it('fixes horizontal merging in either direction and marks duplicates for review', () => {
    const merged = mergeNearbyRegions([
      { bbox: { x0: 10, y0: 0, x1: 20, y1: 10 }, area: 10 },
      { bbox: { x0: 0, y0: 0, x1: 8, y1: 10 }, area: 10 },
    ], { horizontalGap: 3 });
    expect(merged).toHaveLength(1);
    const region: VisualRegion = { id: 'a', pageNumber: 1, bbox: { x0: 0, y0: 0, x1: 10, y1: 10 }, kind: 'logo', included: true };
    const duplicate: VisualRegion = { ...region, id: 'b', bbox: { x0: 1, y0: 1, x1: 10, y1: 10 } };
    const result = deduplicateVisualRegions([region, duplicate]);
    expect(result.find((item) => item.id === 'b')).toMatchObject({ included: false, duplicateOf: 'a' });
  });
});
