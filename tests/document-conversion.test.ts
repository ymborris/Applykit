import { readFile } from 'node:fs/promises';
import { PDFDocument } from 'pdf-lib';
import JSZip from 'jszip';
import { Document, ImageRun, Packer, Paragraph, TextRun } from 'docx';
import { describe, expect, it } from 'vitest';
import { extractDocxText, textToPdf, wordToImages, wordToPdf } from '@/lib/document-conversion';
import { extractPdfText } from '@/lib/pdf-processor';
import { pdfToWord } from '@/lib/pdf-word';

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

  it('preserves dotted and Unicode text instead of replacing it with question marks', async () => {
    const fontBytes = {
      regular: new Uint8Array(await readFile('public/pdfjs/standard_fonts/LiberationSans-Regular.ttf')),
      bold: new Uint8Array(await readFile('public/pdfjs/standard_fonts/LiberationSans-Bold.ttf')),
    };
    const original = 'Resume\nCafé — Douala\n(............................................)';
    const blob = await textToPdf(original, { fontBytes });
    expect(blob.type).toBe('application/pdf');
    const extracted = await extractPdfText(blob);
    expect(extracted).toContain('Café — Douala');
    expect(extracted).toContain('(............................................)');
    expect(extracted).not.toContain('????');
    const word = await pdfToWord(blob);
    const wordZip = await JSZip.loadAsync(await word.arrayBuffer());
    const xml = await wordZip.file('word/document.xml')?.async('string');
    expect(xml).toContain('Café — Douala');
    expect(xml).toContain('(............................................)');
    expect(xml).not.toContain('????');
  });

  it('exports embedded images from an image-only DOCX instead of failing on empty text', async () => {
    const png = new Uint8Array(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64'));
    const imageDocument = new Document({ sections: [{ properties: {}, children: [new Paragraph({ children: [new ImageRun({
      data: png, type: 'png', transformation: { width: 1, height: 1 },
    })] })] }] });
    const output = await wordToImages(await Packer.toBlob(imageDocument));
    const zip = await JSZip.loadAsync(await output.arrayBuffer());
    expect(zip.file('page-001.png')).not.toBeNull();
    expect(zip.file('README.txt')).not.toBeNull();
  });

  it('rejects empty text instead of creating a blank document', async () => {
    await expect(textToPdf('  \n ')).rejects.toThrow('no readable text');
  });
});
