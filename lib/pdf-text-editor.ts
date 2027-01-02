import { PDFDocument, rgb } from 'pdf-lib';
import { blobFromBytes } from '@/lib/blob';
import { embedPdfFonts } from '@/lib/pdf-font';
import { extractPdfPageTexts, inspectPdfScans, type PdfProcessingOptions } from '@/lib/pdf-processor';
import { wrapPdfText } from '@/lib/pdf-writer';

export const PDF_TEXT_EDITOR_MAX_PAGES = 50;

export class ImageOnlyPdfError extends Error {
  constructor() {
    super('This PDF appears to be image-only. The text editor was not charged. Use OCR first, then edit the extracted text.');
    this.name = 'ImageOnlyPdfError';
  }
}

export async function inspectTextPdf(file: Blob, options: PdfProcessingOptions = {}) {
  const inspection = await inspectPdfScans(file, options);
  const pages = await extractPdfPageTexts(file, options);
  return { ...inspection, pages, textBased: inspection.scannedPages < inspection.pageCount };
}

export function assertTextEditorPageCount(pageCount: number) {
  if (!Number.isInteger(pageCount) || pageCount < 1 || pageCount > PDF_TEXT_EDITOR_MAX_PAGES) {
    throw new Error(`Text PDF editing supports 1–${PDF_TEXT_EDITOR_MAX_PAGES} pages.`);
  }
  return pageCount;
}

/** Rebuild editable text pages locally. Original complex graphics/layout are not promised. */
export async function createEditedTextPdf(source: Blob, editedPages: string[]): Promise<Blob> {
  const original = await PDFDocument.load(new Uint8Array(await source.arrayBuffer()), { ignoreEncryption: false });
  const pageCount = assertTextEditorPageCount(original.getPageCount());
  if (editedPages.length !== pageCount) throw new Error('Edit the text for every page before downloading.');
  if (editedPages.every((text) => !text.trim())) throw new Error('Enter text before downloading the edited PDF.');
  const document = await PDFDocument.create();
  document.setTitle('Edited text-based PDF — ApplyKit');
  document.setProducer('ApplyKit browser-local text editor');
  const { regular, bold } = await embedPdfFonts(document, editedPages.join('\n'));
  const fontSize = 11;
  for (let index = 0; index < pageCount; index += 1) {
    const [sourcePage] = await document.copyPages(original, [index]);
    const { width, height } = sourcePage.getSize();
    const page = document.addPage([width, height]);
    const margin = 42;
    let y = height - margin;
    page.drawText(`Edited page ${index + 1}`, { x: margin, y: y - 10, size: 9, font: bold, color: rgb(0.35, 0.38, 0.48) });
    y -= 30;
    const lines = wrapPdfText(regular, editedPages[index], fontSize, width - margin * 2);
    for (const line of lines) {
      if (y - fontSize - 5 < margin) throw new Error(`Edited page ${index + 1} is too long for its original page size. Shorten the text or use a larger page.`);
      page.drawText(line || ' ', { x: margin, y: y - fontSize, size: fontSize, font: regular, color: rgb(0.09, 0.14, 0.24) });
      y -= fontSize + 5;
    }
  }
  return blobFromBytes(await document.save());
}
