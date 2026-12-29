import { PDFDocument, StandardFonts } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { extractPdfText, inspectPdfScans } from '@/lib/pdf-processor';

describe('browser-local PDF processing', () => {
  it('extracts selectable text from a real PDF', async () => {
    const pdf = await PDFDocument.create();
    const page = pdf.addPage([300, 200]);
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    page.drawText('ApplyKit PDF text extraction', { x: 20, y: 100, size: 14, font });
    const bytes = await pdf.save();
    const buffer = new ArrayBuffer(bytes.byteLength);
    new Uint8Array(buffer).set(bytes);
    const file = new Blob([buffer], { type: 'application/pdf' });
    const text = await extractPdfText(file);
    expect(text).toContain('ApplyKit PDF text extraction');
  });

  it('flags pages with little selectable text without treating it as a guarantee', async () => {
    const pdf = await PDFDocument.create();
    const textPage = pdf.addPage([300, 200]);
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    textPage.drawText('Selectable text on this page', { x: 20, y: 100, size: 14, font });
    pdf.addPage([300, 200]);
    const bytes = await pdf.save();
    const buffer = new ArrayBuffer(bytes.byteLength);
    new Uint8Array(buffer).set(bytes);
    const inspection = await inspectPdfScans(new Blob([buffer], { type: 'application/pdf' }));
    expect(inspection.pageCount).toBe(2);
    expect(inspection.scannedPages).toBe(1);
    expect(inspection.pages[0].likelyScanned).toBe(false);
    expect(inspection.pages[1].likelyScanned).toBe(true);
  });
});
