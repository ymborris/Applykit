import { PDFDocument } from 'pdf-lib';
import { Document, Packer, Paragraph, TextRun } from 'docx';
import { describe, expect, it } from 'vitest';
import { extractDocxText, textToPdf, wordToPdf } from '@/lib/document-conversion';

async function makeDocx(text: string): Promise<Blob> {
  const document = new Document({
    sections: [{ properties: {}, children: text.split('\n').map((line) => new Paragraph({ children: [new TextRun(line)] })) }],
  });
  return Packer.toBlob(document);
}

describe('local document conversion', () => {
  it('extracts DOCX text and creates a readable PDF without a server', async () => {
    const docx = await makeDocx('ApplyKit conversion test\nSecond paragraph');
    expect(await extractDocxText(docx)).toContain('ApplyKit conversion test');
    const blob = await wordToPdf(docx);
    expect(blob.type).toBe('application/pdf');
    const pdf = await PDFDocument.load(await blob.arrayBuffer());
    expect(pdf.getPageCount()).toBeGreaterThan(0);
  });

  it('rejects empty text instead of creating a blank document', async () => {
    await expect(textToPdf('  \n ')).rejects.toThrow('no readable text');
  });
});
