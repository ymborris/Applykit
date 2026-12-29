import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';
import { blobFromBytes } from '@/lib/blob';
import {
  canvasToBlob,
  closeImageSource,
  loadImageFile,
} from '@/lib/image';
import { parsePageRanges } from '@/lib/pdf';
import { renderPdfPages, type RenderedPdfPage } from '@/lib/pdf-processor';

export type PdfRotation = 0 | 90 | 180 | 270;
export type WatermarkPosition = 'center' | 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
export type PageNumberPosition = 'bottom-center' | 'bottom-right' | 'top-center';

async function load(file: Blob) {
  return PDFDocument.load(new Uint8Array(await file.arrayBuffer()), { ignoreEncryption: false });
}

function output(document: PDFDocument) {
  document.setProducer('ApplyKit browser-local PDF tool');
  return blobFromBytesPromise(document);
}

async function blobFromBytesPromise(document: PDFDocument): Promise<Blob> {
  return blobFromBytes(await document.save({ useObjectStreams: true }));
}

export function normalizePdfRotation(value: number): PdfRotation {
  if (!Number.isFinite(value) || value % 90 !== 0) throw new Error('Rotation must be a multiple of 90 degrees.');
  const normalized = ((value % 360) + 360) % 360;
  return normalized as PdfRotation;
}

/** Parse an ordered page sequence; ranges are expanded in their written order. */
export function parsePageSequence(value: string, pageCount: number): number[] {
  if (!Number.isInteger(pageCount) || pageCount < 1) throw new Error('The PDF has no pages.');
  if (!value.trim()) return Array.from({ length: pageCount }, (_, index) => index + 1);
  const pages: number[] = [];
  const seen = new Set<number>();
  for (const part of value.split(',').map((item) => item.trim()).filter(Boolean)) {
    const match = part.match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if (!match) throw new Error(`“${part}” is not a valid page or page range.`);
    const start = Number(match[1]);
    const end = Number(match[2] ?? match[1]);
    if (start < 1 || end < start || end > pageCount) throw new Error(`Page range ${part} is outside this PDF's 1–${pageCount} pages.`);
    for (let page = start; page <= end; page += 1) {
      if (seen.has(page)) throw new Error(`Page ${page} appears more than once. Remove duplicates before organizing.`);
      seen.add(page);
      pages.push(page);
    }
  }
  if (!pages.length) throw new Error('Select at least one page.');
  return pages;
}

export async function getPdfPageCount(file: Blob): Promise<number> {
  const source = await load(file);
  return source.getPageCount();
}

/** Rotate selected pages without rasterizing or uploading the document. */
export async function rotatePdf(file: Blob, angle: number, pageRange = ''): Promise<Blob> {
  const rotation = normalizePdfRotation(angle);
  const source = await load(file);
  const selected = pageRange.trim() ? parsePageRanges(pageRange, source.getPageCount()) : source.getPageIndices().map((index) => index + 1);
  for (const pageNumber of selected) {
    const page = source.getPage(pageNumber - 1);
    page.setRotation(degrees((page.getRotation().angle + rotation + 360) % 360));
  }
  return output(source);
}

export type OrganizePdfOptions = {
  rotation?: number;
  addBlankPageAfterEach?: boolean;
};

/** Reorder/extract pages and optionally rotate them or insert blank pages. */
export async function organizePdf(file: Blob, sequence = '', options: OrganizePdfOptions = {}): Promise<Blob> {
  const source = await load(file);
  const order = parsePageSequence(sequence, source.getPageCount());
  const rotation = normalizePdfRotation(options.rotation ?? 0);
  const document = await PDFDocument.create();
  for (const pageNumber of order) {
    const [page] = await document.copyPages(source, [pageNumber - 1]);
    if (rotation) page.setRotation(degrees((page.getRotation().angle + rotation + 360) % 360));
    document.addPage(page);
    if (options.addBlankPageAfterEach) {
      const { width, height } = page.getSize();
      document.addPage([width, height]);
    }
  }
  return output(document);
}

function pdfSafeText(value: string): string {
  return value.replace(/[\r\n\t]+/g, ' ').replace(/[^\x20-\xFF]/g, '?').trim().slice(0, 120);
}

export type WatermarkOptions = {
  text: string;
  fontSize?: number;
  opacity?: number;
  angle?: number;
  position?: WatermarkPosition;
};

/** Add a visible text watermark to every page. */
export async function addPdfWatermark(file: Blob, options: WatermarkOptions): Promise<Blob> {
  const text = pdfSafeText(options.text);
  if (!text) throw new Error('Enter watermark text.');
  const fontSize = options.fontSize ?? 42;
  const opacity = options.opacity ?? 0.18;
  const angle = options.angle ?? 45;
  if (!Number.isFinite(fontSize) || fontSize < 6 || fontSize > 144) throw new Error('Watermark font size must be between 6 and 144.');
  if (!Number.isFinite(opacity) || opacity < 0.05 || opacity > 1) throw new Error('Watermark opacity must be between 5% and 100%.');
  if (!Number.isFinite(angle)) throw new Error('Watermark angle must be a number.');
  const source = await load(file);
  const font = await source.embedFont(StandardFonts.HelveticaBold);
  const position = options.position ?? 'center';
  for (const page of source.getPages()) {
    const { width, height } = page.getSize();
    const textWidth = font.widthOfTextAtSize(text, fontSize);
    let x = (width - textWidth) / 2;
    let y = (height - fontSize) / 2;
    if (position === 'top-left') { x = 36; y = height - fontSize - 36; }
    if (position === 'top-right') { x = width - textWidth - 36; y = height - fontSize - 36; }
    if (position === 'bottom-left') { x = 36; y = 36; }
    if (position === 'bottom-right') { x = width - textWidth - 36; y = 36; }
    page.drawText(text, {
      x, y, size: fontSize, font, color: rgb(0.25, 0.25, 0.25), opacity,
      rotate: degrees(angle),
    });
  }
  return output(source);
}

export type PageNumberOptions = {
  startNumber?: number;
  fontSize?: number;
  position?: PageNumberPosition;
};

/** Add visible page numbers; this is not a digital signature or PDF/A conversion. */
export async function addPdfPageNumbers(file: Blob, options: PageNumberOptions = {}): Promise<Blob> {
  const source = await load(file);
  const pages = source.getPages();
  const startNumber = options.startNumber ?? 1;
  const fontSize = options.fontSize ?? 10;
  if (!Number.isInteger(startNumber) || startNumber < 0) throw new Error('Starting page number must be a non-negative whole number.');
  if (!Number.isFinite(fontSize) || fontSize < 6 || fontSize > 72) throw new Error('Page-number font size must be between 6 and 72.');
  const font = await source.embedFont(StandardFonts.Helvetica);
  const position = options.position ?? 'bottom-center';
  pages.forEach((page, index) => {
    const { width, height } = page.getSize();
    const text = `Page ${startNumber + index} of ${startNumber + pages.length - 1}`;
    const textWidth = font.widthOfTextAtSize(text, fontSize);
    const x = position === 'bottom-right' ? width - textWidth - 36 : position === 'top-center' ? (width - textWidth) / 2 : (width - textWidth) / 2;
    const y = position === 'top-center' ? height - fontSize - 24 : 24;
    page.drawText(text, { x, y, size: fontSize, font, color: rgb(0.15, 0.15, 0.15) });
  });
  return output(source);
}

export type PdfRedaction = {
  pageNumber: number;
  /** Normalized coordinates: 0 is the left/top edge and 1 is the right/bottom edge. */
  x: number;
  y: number;
  width: number;
  height: number;
  color?: 'white' | 'black';
};

export function normalizePdfRedactions(value: PdfRedaction[], pageCount: number): Required<PdfRedaction>[] {
  if (!Number.isInteger(pageCount) || pageCount < 1) throw new Error('The PDF has no pages.');
  if (!Array.isArray(value) || value.length === 0) throw new Error('Add at least one redaction rectangle.');
  if (value.length > 100) throw new Error('Use no more than 100 redaction rectangles at a time.');
  return value.map((region) => {
    if (!Number.isInteger(region.pageNumber) || region.pageNumber < 1 || region.pageNumber > pageCount) {
      throw new Error(`Redaction page must be between 1 and ${pageCount}.`);
    }
    if (![region.x, region.y, region.width, region.height].every(Number.isFinite)) {
      throw new Error('Redaction coordinates must be numbers.');
    }
    if (region.x < 0 || region.y < 0 || region.width <= 0 || region.height <= 0
      || region.x + region.width > 1.000001 || region.y + region.height > 1.000001) {
      throw new Error('Each redaction must have a positive size and stay inside its page.');
    }
    if (region.color && region.color !== 'white' && region.color !== 'black') {
      throw new Error('Redaction color must be white or black.');
    }
    const x = Math.min(1, region.x);
    const y = Math.min(1, region.y);
    const width = Math.min(1 - x, region.width);
    const height = Math.min(1 - y, region.height);
    if (width <= 0 || height <= 0) {
      throw new Error('Each redaction must cover a positive area inside its page.');
    }
    return {
      pageNumber: region.pageNumber,
      x,
      y,
      width,
      height,
      color: region.color ?? 'white',
    };
  });
}

async function rasterizeWithRedactions(
  page: RenderedPdfPage,
  regions: Required<PdfRedaction>[],
): Promise<Blob> {
  const source = await loadImageFile(page.blob);
  try {
    const canvas = window.document.createElement('canvas');
    canvas.width = page.width;
    canvas.height = page.height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('This browser could not create a redaction canvas.');
    context.drawImage(source, 0, 0, page.width, page.height);
    for (const region of regions) {
      context.fillStyle = region.color === 'black' ? '#000000' : '#ffffff';
      const x = Math.floor(region.x * page.width);
      const y = Math.floor(region.y * page.height);
      const width = Math.max(1, Math.ceil(region.width * page.width));
      const height = Math.max(1, Math.ceil(region.height * page.height));
      context.fillRect(x, y, width, height);
    }
    return await canvasToBlob(canvas, 'image/png');
  } finally {
    closeImageSource(source);
  }
}

/**
 * Permanently redact by rendering pages and writing a NEW image-only PDF. A
 * rectangle drawn over the original PDF is not sufficient because hidden text
 * can remain extractable. The source file is never modified or uploaded.
 */
export async function redactPdf(file: Blob, value: PdfRedaction[]): Promise<Blob> {
  if (typeof window === 'undefined') throw new Error('PDF redaction is only available in a browser.');
  const pageCount = await getPdfPageCount(file);
  if (pageCount > 50) throw new Error('Redaction is limited to 50 pages per batch to protect browser memory.');
  const regions = normalizePdfRedactions(value, pageCount);
  const rendered = await renderPdfPages(file, { renderScale: 2, imageType: 'png' });
  const document = await PDFDocument.create();
  document.setProducer('ApplyKit browser-local permanent redaction');
  for (let index = 0; index < rendered.length; index += 1) {
    const page = rendered[index];
    const pageRegions = regions.filter((region) => region.pageNumber === index + 1);
    const blob = pageRegions.length
      ? await rasterizeWithRedactions(page, pageRegions)
      : page.blob;
    const image = await document.embedPng(new Uint8Array(await blob.arrayBuffer()));
    const outputPage = document.addPage([page.pointWidth, page.pointHeight]);
    outputPage.drawImage(image, { x: 0, y: 0, width: page.pointWidth, height: page.pointHeight });
  }
  return output(document);
}
