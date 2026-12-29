import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import {
  addPdfPageNumbers,
  addPdfWatermark,
  normalizePdfRotation,
  normalizePdfRedactions,
  organizePdf,
  parsePageSequence,
  rotatePdf,
} from '@/lib/pdf-edit';

async function samplePdf(pageCount = 3) {
  const document = await PDFDocument.create();
  for (let index = 0; index < pageCount; index += 1) document.addPage([300 + index, 400 + index]);
  const bytes = await document.save();
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return new Blob([buffer], { type: 'application/pdf' });
}

describe('browser-local PDF editing primitives', () => {
  it('validates rotations and ordered page sequences', () => {
    expect(normalizePdfRotation(-90)).toBe(270);
    expect(() => normalizePdfRotation(45)).toThrow('multiple of 90');
    expect(parsePageSequence('3, 1-2', 3)).toEqual([3, 1, 2]);
    expect(() => parsePageSequence('1,1', 3)).toThrow('more than once');
    expect(() => parsePageSequence('4', 3)).toThrow('outside');
  });

  it('rotates only selected pages and organizes/removes/inserts pages', async () => {
    const source = await samplePdf();
    const rotated = await PDFDocument.load(await rotatePdf(source, 90, '2').then((blob) => blob.arrayBuffer()));
    expect(rotated.getPage(0).getRotation().angle).toBe(0);
    expect(rotated.getPage(1).getRotation().angle).toBe(90);
    const organizedBlob = await organizePdf(source, '3,1', { rotation: 180, addBlankPageAfterEach: true });
    const organized = await PDFDocument.load(await organizedBlob.arrayBuffer());
    expect(organized.getPageCount()).toBe(4);
    expect(organized.getPage(0).getRotation().angle).toBe(180);
    expect(organized.getPage(0).getSize().width).toBe(302);
    expect(organized.getPage(2).getSize().width).toBe(300);

    const reordered = await PDFDocument.load(await organizePdf(source, '2,1').then((blob) => blob.arrayBuffer()));
    expect(reordered.getPage(0).getRotation().angle).toBe(0);
    expect(reordered.getPage(1).getRotation().angle).toBe(0);
    expect(reordered.getPage(0).getSize()).toEqual({ width: 301, height: 401 });

    const rotatedSource = await rotatePdf(source, 90, '1');
    const preserved = await PDFDocument.load(await organizePdf(rotatedSource, '1').then((blob) => blob.arrayBuffer()));
    expect(preserved.getPage(0).getRotation().angle).toBe(90);
  });

  it('validates normalized redaction rectangles and page bounds', () => {
    expect(normalizePdfRedactions([{ pageNumber: 1, x: 0.1, y: 0.2, width: 0.5, height: 0.25 }], 3)[0]).toMatchObject({
      pageNumber: 1, x: 0.1, y: 0.2, width: 0.5, height: 0.25, color: 'white',
    });
    expect(() => normalizePdfRedactions([{ pageNumber: 4, x: 0, y: 0, width: 0.5, height: 0.5 }], 3)).toThrow('between 1 and 3');
    expect(() => normalizePdfRedactions([{ pageNumber: 1, x: 0.8, y: 0, width: 0.5, height: 0.5 }], 3)).toThrow('inside');
    expect(() => normalizePdfRedactions([], 3)).toThrow('at least one');
    expect(() => normalizePdfRedactions([{ pageNumber: 1, x: 1, y: 0, width: 0.0000001, height: 0.5 }], 3)).toThrow('positive area');
  });

  it('adds watermark and page-number content without changing page count', async () => {
    const source = await samplePdf(2);
    const watermarked = await addPdfWatermark(source, { text: 'Confidential', opacity: 0.2 });
    const numbered = await addPdfPageNumbers(watermarked, { startNumber: 4 });
    const document = await PDFDocument.load(await numbered.arrayBuffer());
    expect(document.getPageCount()).toBe(2);
    expect(numbered.size).toBeGreaterThan(source.size);
  });
});
