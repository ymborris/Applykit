import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import { blobFromBytes } from '@/lib/blob';

/** Reusable download formats for deterministic tool outputs. */
export const OUTPUT_FORMATS = ['pdf', 'docx', 'png', 'text'] as const;
export type OutputFormat = typeof OUTPUT_FORMATS[number];

export const OUTPUT_FORMAT_LABELS: Record<OutputFormat, string> = {
  pdf: 'PDF',
  docx: 'Word (DOCX)',
  png: 'Image (PNG)',
  text: 'Text (.txt)',
};

/**
 * One reusable multi-select: minimum one, maximum two formats. The charge for
 * a paid unit never scales with the number of chosen formats.
 */
export function normalizeOutputFormats(value: Iterable<string>, min = 1, max = 2): OutputFormat[] {
  const seen = new Set<string>();
  for (const item of value) {
    if (!OUTPUT_FORMATS.includes(item as OutputFormat)) throw new Error(`Unsupported download format: ${item}.`);
    seen.add(item);
  }
  const formats = OUTPUT_FORMATS.filter((format) => seen.has(format));
  if (formats.length < min) throw new Error(`Choose at least ${min} download format${min === 1 ? '' : 's'}.`);
  if (formats.length > max) throw new Error(`Choose at most ${max} download formats — pick ${max} or fewer.`);
  return formats;
}

export type OutputDocument = {
  title: string;
  /** File base name without extension. */
  slug: string;
  /** Paragraphs keep their line structure; blank entries render as spacing. */
  paragraphs: string[];
  footer?: string;
};

async function buildTextPdf(document: OutputDocument): Promise<Blob> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(document.title);
  pdf.setProducer('ApplyKit browser-local document tool');
  const text = document.paragraphs.join('\n');
  const { regular, bold } = await embedFontsFor(pdf, text);
  const width = 595.28;
  const height = 841.89;
  const margin = 52;
  const size = 11;
  const lineHeight = size + 5;
  let page = pdf.addPage([width, height]);
  let y = height - margin;
  page.drawText(sanitize(document.title).slice(0, 90), { x: margin, y: y - 13, size: 13, font: bold, color: rgb(0.09, 0.14, 0.24) });
  y -= 26;
  for (const paragraph of document.paragraphs) {
    const lines = paragraph.trim() ? wrapLines(regular, paragraph, size, width - margin * 2) : [''];
    for (const value of lines) {
      if (y - lineHeight < margin + (document.footer ? 22 : 0)) {
        page = pdf.addPage([width, height]);
        y = height - margin;
      }
      if (value) page.drawText(value, { x: margin, y: y - size, size, font: regular, color: rgb(0.16, 0.21, 0.32) });
      y -= value ? lineHeight : lineHeight * 0.6;
    }
  }
  if (document.footer) {
    const footerLines = wrapLines(regular, document.footer, 8.5, width - margin * 2);
    for (const value of footerLines.slice(0, 3)) {
      page.drawText(value, { x: margin, y: 26, size: 8.5, font: regular, color: rgb(0.42, 0.46, 0.54) });
    }
  }
  return blobFromBytes(await pdf.save());
}

async function embedFontsFor(pdf: PDFDocument, text: string) {
  const { embedPdfFonts } = await import('@/lib/pdf-font');
  return embedPdfFonts(pdf, text);
}

async function buildDocx(document: OutputDocument): Promise<Blob> {
  const { Document, Packer, Paragraph, TextRun, HeadingLevel } = await import('docx');
  const children = [
    new Paragraph({ text: sanitize(document.title), heading: HeadingLevel.HEADING_1 }),
    ...document.paragraphs.flatMap((paragraph) => {
      if (!paragraph.trim()) return [new Paragraph({ text: '' })];
      return paragraph.split('\n').filter((line) => line.trim()).map((line) => new Paragraph({
        children: [new TextRun({ text: sanitize(line), size: 22 })],
        spacing: { after: 120 },
      }));
    }),
  ];
  if (document.footer) {
    children.push(new Paragraph({ text: '' }));
    children.push(new Paragraph({ children: [new TextRun({ text: sanitize(document.footer), size: 17, color: '6b7280' })] }));
  }
  const packerDoc = new Document({ sections: [{ children }] });
  return Packer.toBlob(packerDoc);
}

/** Deterministic canvas rendering; browser-only by design (no server rasterizer). */
async function buildPng(output: OutputDocument): Promise<Blob> {
  if (typeof window === 'undefined' || typeof window.document === 'undefined') {
    throw new Error('PNG export is only available in a browser.');
  }
  const document = output;
  const canvas = window.document.createElement('canvas');
  const scale = 2;
  const width = 1000;
  const padding = 48;
  const lineHeight = 26;
  const charsPerLine = 88;
  const rows: string[] = [document.title, ''];
  for (const paragraph of document.paragraphs) {
    if (!paragraph.trim()) { rows.push(''); continue; }
    for (const line of paragraph.split('\n')) {
      const words = line.split(/\s+/).filter(Boolean);
      let current = '';
      for (const word of words) {
        const candidate = current ? `${current} ${word}` : word;
        if (current && candidate.length > charsPerLine) { rows.push(current); current = word; }
        else current = candidate;
      }
      if (current) rows.push(current);
    }
    rows.push('');
  }
  if (document.footer) rows.push('', ...wrapSimple(document.footer, charsPerLine));
  const height = Math.max(200, rows.length * lineHeight + padding * 2);
  canvas.width = width * scale;
  canvas.height = height * scale;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This browser could not create an image canvas.');
  context.scale(scale, scale);
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, width, height);
  context.fillStyle = '#17233c';
  context.textBaseline = 'top';
  rows.forEach((row, index) => {
    if (!row) return;
    const isTitle = index === 0;
    context.font = isTitle ? 'bold 20px Arial, sans-serif' : '14px Arial, sans-serif';
    context.fillStyle = isTitle ? '#17233c' : '#293449';
    context.fillText(row, padding, padding + index * lineHeight);
  });
  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('The browser could not encode this image.')), 'image/png');
  });
}

function wrapSimple(value: string, maxWidth: number): string[] {
  const words = value.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (current && candidate.length > maxWidth) { lines.push(current); current = word; }
    else current = candidate;
  }
  if (current) lines.push(current);
  return lines;
}

function sanitize(value: string): string {
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
}

function wrapLines(font: Awaited<ReturnType<PDFDocument['embedFont']>>, value: string, size: number, maxWidth: number): string[] {
  const clean = sanitize(value).replace(/\r/g, '').split('\n');
  const lines: string[] = [];
  for (const paragraph of clean) {
    const words = paragraph.split(/\s+/).filter(Boolean);
    let line = '';
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (line && font.widthOfTextAtSize(candidate, size) > maxWidth) {
        lines.push(line);
        line = word;
      } else line = candidate;
    }
    if (line) lines.push(line);
    if (!words.length) lines.push('');
  }
  return lines.length ? lines : [''];
}

/** Build one file per selected format; callers may zip multiple files. */
export async function buildOutputFile(format: OutputFormat, document: OutputDocument): Promise<{ name: string; blob: Blob }> {
  switch (format) {
    case 'pdf': return { name: `${document.slug}.pdf`, blob: await buildTextPdf(document) };
    case 'docx': return { name: `${document.slug}.docx`, blob: await buildDocx(document) };
    case 'png': return { name: `${document.slug}.png`, blob: await buildPng(document) };
    case 'text': return {
      name: `${document.slug}.txt`,
      blob: new Blob([[document.title, '', ...document.paragraphs].join('\n\n'), document.footer ? `\n\n${document.footer}` : ''], { type: 'text/plain;charset=utf-8' }),
    };
  }
}

/** Build a single blob: the file when one format is chosen, a ZIP when two are. */
export async function buildOutputBundle(formats: OutputFormat[], document: OutputDocument & { slug: string }): Promise<Blob> {
  const normalized = normalizeOutputFormats(formats);
  const files: Array<{ name: string; blob: Blob }> = [];
  for (const format of normalized) files.push(await buildOutputFile(format, document));
  if (files.length === 1) return files[0].blob;
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  for (const file of files) zip.file(file.name, file.blob);
  return zip.generateAsync({ type: 'blob' });
}

export function outputBundleFilename(slug: string, formats: OutputFormat[]): string {
  return formats.length === 1 ? `${slug}.${formats[0] === 'text' ? 'txt' : formats[0]}` : `${slug}-applykit-formats.zip`;
}
