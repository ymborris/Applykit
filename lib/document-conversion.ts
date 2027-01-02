import { PDFDocument, rgb } from 'pdf-lib';
import { blobFromBytes } from '@/lib/blob';
import { embedPdfFonts, sanitizePdfText, type PdfFontOptions } from '@/lib/pdf-font';
import {
  closeImageSource,
  drawSource,
  imageHeight,
  imageWidth,
  loadImageFile,
  canvasToBlob,
} from '@/lib/image';

const pageWidth = 595.28;
const pageHeight = 841.89;
const margin = 54;

type MammothModule = {
  extractRawText(input: { arrayBuffer: ArrayBuffer } | { buffer: Uint8Array }): Promise<{ value: string }>;
};

function wrapLine(font: import('pdf-lib').PDFFont, text: string, size: number, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (!words.length) return [''];
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (line && font.widthOfTextAtSize(candidate, size) > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
    // Avoid an unbroken URL or ID overflowing the page. This is a text
    // rendering fallback, not a claim to preserve the original Word layout.
    while (font.widthOfTextAtSize(line, size) > maxWidth && line.length > 1) {
      let splitAt = line.length - 1;
      while (splitAt > 1 && font.widthOfTextAtSize(line.slice(0, splitAt), size) > maxWidth) splitAt -= 1;
      lines.push(line.slice(0, splitAt));
      line = line.slice(splitAt);
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** Render extracted text to a simple, readable PDF without a server. */
export async function textToPdf(text: string, options: PdfFontOptions = {}): Promise<Blob> {
  const safeText = sanitizePdfText(text);
  if (!safeText.trim()) throw new Error('There is no readable text to convert.');
  const document = await PDFDocument.create();
  document.setTitle('ApplyKit document conversion');
  document.setProducer('ApplyKit browser-local document conversion');
  const { regular, bold } = await embedPdfFonts(document, safeText, options);
  let page = document.addPage([pageWidth, pageHeight]);
  let y = pageHeight - margin;

  function newPageIfNeeded(height: number) {
    if (y - height < margin) {
      page = document.addPage([pageWidth, pageHeight]);
      y = pageHeight - margin;
    }
  }

  function drawLine(value: string, size = 11, isBold = false) {
    const font = isBold ? bold : regular;
    const lines = wrapLine(font, value, size, pageWidth - margin * 2);
    for (const line of lines) {
      newPageIfNeeded(size + 6);
      page.drawText(line || ' ', { x: margin, y: y - size, size, font, color: rgb(0.09, 0.14, 0.24) });
      y -= size + 6;
    }
  }

  const lines = safeText.split('\n');
  lines.forEach((line, index) => {
    if (!line.trim()) {
      y -= 7;
      return;
    }
    drawLine(line, index === 0 ? 18 : 11, index === 0);
  });
  return blobFromBytes(await document.save());
}

/** Extract DOCX text locally. No document bytes or text are sent to a server. */
export async function extractDocxText(file: Blob): Promise<string> {
  try {
    const mammoth = await import('mammoth') as unknown as MammothModule;
    const arrayBuffer = await file.arrayBuffer();
    // Mammoth's Node build expects `buffer`; its browser build expects
    // `arrayBuffer`. Keep the input local to the current runtime.
    const input = typeof window === 'undefined'
      ? { buffer: new Uint8Array(arrayBuffer) }
      : { arrayBuffer };
    const result = await mammoth.extractRawText(input);
    const text = result.value.replace(/\r/g, '').trim();
    if (!text) throw new Error('No readable text was found in this Word document.');
    return text;
  } catch (caught) {
    if (caught instanceof Error && caught.message === 'No readable text was found in this Word document.') throw caught;
    throw new Error('This DOCX file could not be read. Choose a valid, unencrypted Word document.');
  }
}

/** Convert a DOCX to a simplified PDF using only local text extraction. */
export async function wordToPdf(file: Blob, options: PdfFontOptions = {}): Promise<Blob> {
  return textToPdf(await extractDocxText(file), options);
}

async function embeddedDocxImagesToZip(file: Blob): Promise<Blob | null> {
  const { default: JSZip } = await import('jszip');
  const source = await JSZip.loadAsync(await file.arrayBuffer());
  const media = Object.values(source.files).filter((entry) => !entry.dir && /^word\/media\//i.test(entry.name));
  if (!media.length) return null;
  const output = new JSZip();
  for (let index = 0; index < media.length; index += 1) {
    const entry = media[index];
    const extension = entry.name.split('.').pop()?.toLowerCase() || 'png';
    output.file(`page-${String(index + 1).padStart(3, '0')}.${extension}`, await entry.async('uint8array'));
  }
  output.file('README.txt', 'This DOCX contained embedded images but no readable text. The original embedded images were exported locally without OCR or layout reconstruction.\n');
  return output.generateAsync({ type: 'blob' });
}

/** Render Word text to page images, with a local embedded-image fallback. */
export async function wordToImages(file: Blob, options: PdfFontOptions = {}) {
  try {
    const pdf = await wordToPdf(file, options);
    const { pdfToImages } = await import('@/lib/pdf-processor');
    return await pdfToImages(pdf);
  } catch (caught) {
    if (!(caught instanceof Error) || caught.message !== 'No readable text was found in this Word document.') throw caught;
    const fallback = await embeddedDocxImagesToZip(file);
    if (!fallback) throw caught;
    return fallback;
  }
}

type PreparedImage = { data: Uint8Array; width: number; height: number };

async function prepareImage(file: Blob): Promise<PreparedImage> {
  const source = await loadImageFile(file);
  try {
    const originalWidth = imageWidth(source);
    const originalHeight = imageHeight(source);
    const scale = Math.min(1, 4096 / originalWidth, 4096 / originalHeight);
    const width = Math.max(1, Math.round(originalWidth * scale));
    const height = Math.max(1, Math.round(originalHeight * scale));
    const canvas = drawSource(source, width, height);
    const png = await canvasToBlob(canvas, 'image/png');
    return { data: new Uint8Array(await png.arrayBuffer()), width, height };
  } finally {
    closeImageSource(source);
  }
}

/** Embed browser-normalized images in a new editable DOCX. */
export async function imagesToWord(files: Blob[]): Promise<Blob> {
  if (!files.length) throw new Error('Choose at least one image.');
  if (files.length > 20) throw new Error('Choose no more than 20 images at a time.');
  const { Document, Packer, Paragraph, ImageRun } = await import('docx');
  const children: InstanceType<typeof Paragraph>[] = [];
  for (const file of files) {
    const image = await prepareImage(file);
    // Keep images inside a printable Word page while retaining aspect ratio.
    const displayScale = Math.min(1, 600 / image.width, 700 / image.height);
    children.push(new Paragraph({
      children: [new ImageRun({
        data: image.data,
        type: 'png',
        transformation: {
          width: Math.max(1, Math.round(image.width * displayScale)),
          height: Math.max(1, Math.round(image.height * displayScale)),
        },
      })],
    }));
  }
  const document = new Document({
    creator: 'ApplyKit',
    title: 'Images document',
    description: 'Images embedded locally by ApplyKit.',
    sections: [{ properties: {}, children }],
  });
  return Packer.toBlob(document);
}
