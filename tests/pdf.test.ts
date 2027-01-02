import { PDFDocument } from 'pdf-lib';
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { blobFromBytes } from '@/lib/blob';
import { extractPdfPages, imagesToPdfZip, mergePdfs, parsePageRanges } from '@/lib/pdf';

async function pdfFile(pageCount: number, name: string): Promise<File> {
  const document = await PDFDocument.create();
  for (let index = 0; index < pageCount; index += 1) document.addPage([200, 200]);
  return new File([blobFromBytes(await document.save())], name, { type: 'application/pdf' });
}

describe('PDF utilities', () => {
  it('parses page ranges and rejects out-of-range input', () => {
    expect(parsePageRanges('1-3, 5, 2', 5)).toEqual([1, 2, 3, 5]);
    expect(() => parsePageRanges('6', 5)).toThrow(/outside/);
    expect(() => parsePageRanges('3-1', 5)).toThrow(/outside/);
  });

  it('packages one combined PDF in a ZIP only for multiple images', async () => {
    const source = await PDFDocument.create();
    source.addPage([200, 200]);
    const pdf = blobFromBytes(await source.save());
    const files = [new File(['one'], 'one.png', { type: 'image/png' }), new File(['two'], 'two.png', { type: 'image/png' })];
    const zip = await imagesToPdfZip(files, pdf);
    const loaded = await JSZip.loadAsync(await zip.arrayBuffer());
    expect(Object.keys(loaded.files)).toEqual(['applykit-images.pdf']);
    expect(await loaded.file('applykit-images.pdf')?.async('uint8array')).toEqual(new Uint8Array(await pdf.arrayBuffer()));
    await expect(imagesToPdfZip(files.slice(0, 1), pdf)).rejects.toThrow('only needed');
  });

  it('merges PDFs and extracts selected pages', async () => {
    const merged = await mergePdfs([await pdfFile(2, 'one.pdf'), await pdfFile(1, 'two.pdf')]);
    expect((await PDFDocument.load(await merged.arrayBuffer())).getPageCount()).toBe(3);
    const extracted = await extractPdfPages(await pdfFile(4, 'four.pdf'), '2-3');
    expect((await PDFDocument.load(await extracted.arrayBuffer())).getPageCount()).toBe(2);
  });
});
