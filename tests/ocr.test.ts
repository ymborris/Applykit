import { describe, expect, it } from 'vitest';
import { combineOcrPages, recognizeImage } from '@/lib/ocr';

describe('browser-local OCR', () => {
  it('combines page text and calculates an average confidence', () => {
    const result = combineOcrPages([
      { pageNumber: 1, text: ' First page ', confidence: 80 },
      { pageNumber: 2, text: ' Second page ', confidence: 100 },
    ]);
    expect(result.text).toBe('Page 1\nFirst page\n\nPage 2\nSecond page');
    expect(result.confidence).toBe(90);
  });

  it('does not pretend OCR is available outside a browser', async () => {
    await expect(recognizeImage(new Blob(['image']))).rejects.toThrow('browser');
  });
});
