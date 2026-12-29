import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { ocrResultToDocx, proofreadOcrText } from '@/lib/ocr-export';

describe('proofread OCR export', () => {
  it('removes unreliable control characters without changing line breaks', () => {
    expect(proofreadOcrText('  Hello\u0000 world  \nNext line\t ')).toBe('Hello world\nNext line');
  });

  it('creates a real DOCX containing the edited page text', async () => {
    const blob = await ocrResultToDocx({
      pages: [{ pageNumber: 1, text: 'Edited by the user', confidence: 90 }],
    });
    expect(blob.type).toBe('application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const xml = await zip.file('word/document.xml')?.async('string');
    expect(xml).toContain('Edited by the user');
    expect(xml).toContain('Page 1');
  });
});
