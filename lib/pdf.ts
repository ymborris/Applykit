import { PDFDocument } from 'pdf-lib';
import JSZip from 'jszip';
import { fileToPngBlob } from '@/lib/image';
import { blobFromBytes } from '@/lib/blob';

async function bytes(file: File): Promise<Uint8Array> {
  return new Uint8Array(await file.arrayBuffer());
}

export async function imagesToPdf(files: File[]): Promise<Blob> {
  if (files.length === 0) throw new Error('Choose at least one image.');
  const document = await PDFDocument.create();
  document.setProducer('ApplyKit browser-local PDF tool');

  for (const file of files) {
    const png = await fileToPngBlob(file);
    const image = await document.embedPng(new Uint8Array(await png.arrayBuffer()));
    const page = document.addPage([image.width, image.height]);
    page.drawImage(image, { x: 0, y: 0, width: image.width, height: image.height });
  }

  return blobFromBytes(await document.save());
}

/** Package one combined image PDF for multi-image selections. */
export async function imagesToPdfZip(files: File[], pdf?: Blob): Promise<Blob> {
  if (files.length < 2) throw new Error('A ZIP is only needed when more than one image is selected.');
  const combined = pdf ?? await imagesToPdf(files);
  const zip = new JSZip();
  zip.file('applykit-images.pdf', combined);
  return zip.generateAsync({ type: 'blob' });
}

export async function mergePdfs(files: File[]): Promise<Blob> {
  if (files.length < 2) throw new Error('Choose at least two PDF files to merge.');
  const document = await PDFDocument.create();
  document.setProducer('ApplyKit browser-local PDF tool');

  for (const file of files) {
    const source = await PDFDocument.load(await bytes(file), { ignoreEncryption: false });
    const pages = await document.copyPages(source, source.getPageIndices());
    pages.forEach((page) => document.addPage(page));
  }

  return blobFromBytes(await document.save());
}

export function parsePageRanges(value: string, pageCount: number): number[] {
  const pages = new Set<number>();
  const parts = value.split(',').map((part) => part.trim()).filter(Boolean);
  if (parts.length === 0) throw new Error('Enter at least one page or page range.');

  for (const part of parts) {
    const match = part.match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if (!match) throw new Error(`“${part}” is not a valid page or page range.`);
    const start = Number(match[1]);
    const end = Number(match[2] ?? match[1]);
    if (start < 1 || end < start || end > pageCount) {
      throw new Error(`Page range ${part} is outside this PDF's 1–${pageCount} pages.`);
    }
    for (let page = start; page <= end; page += 1) pages.add(page);
  }
  return [...pages].sort((a, b) => a - b);
}

export async function extractPdfPages(file: File, value: string): Promise<Blob> {
  const source = await PDFDocument.load(await bytes(file), { ignoreEncryption: false });
  const pageCount = source.getPageCount();
  const pageNumbers = parsePageRanges(value, pageCount);
  const document = await PDFDocument.create();
  document.setProducer('ApplyKit browser-local PDF tool');
  const pages = await document.copyPages(source, pageNumbers.map((page) => page - 1));
  pages.forEach((page) => document.addPage(page));
  return blobFromBytes(await document.save());
}

export async function rewritePdf(file: File): Promise<Blob> {
  const source = await PDFDocument.load(await bytes(file), { ignoreEncryption: false });
  const bytesOut = await source.save({ useObjectStreams: true });
  return blobFromBytes(bytesOut);
}
