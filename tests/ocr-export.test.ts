import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { ocrResultToDocx, ocrResultToReviewedDocx, proofreadOcrText } from '@/lib/ocr-export';

describe('proofread OCR export', () => {
  it('removes unreliable control characters without changing line breaks', () => {
    expect(proofreadOcrText('  Hello\u0000 world  \nNext line\t ')).toBe('Hello world\nNext line');
  });

  it('requires explicit review before creating a visual Word reproduction', async () => {
    await expect(ocrResultToReviewedDocx({
      pages: [{ pageNumber: 1, text: 'Review me', confidence: 90 }],
    }, [], [], { reviewed: false })).rejects.toThrow('Review');
  });

  it('creates a real DOCX containing the edited page text', async () => {
    const blob = await ocrResultToDocx({
      pages: [{ pageNumber: 1, text: 'Edited by the user', confidence: 90 }],
    });
    expect(blob.type).toBe('application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const xml = await zip.file('word/document.xml')?.async('string');
    expect(xml).toContain('Edited by the user');
    expect(xml).not.toContain('Page 1');
  });

  it('labels pages only when the document has more than one page', async () => {
    const blob = await ocrResultToDocx({
      pages: [
        { pageNumber: 1, text: 'First page body', confidence: 90 },
        { pageNumber: 2, text: 'Second page body', confidence: 90 },
      ],
    });
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const xml = await zip.file('word/document.xml')?.async('string');
    expect(xml).toContain('Page 1');
    expect(xml).toContain('Page 2');
    expect(xml).toContain('First page body');
    expect(xml).toContain('Second page body');
  });
});
