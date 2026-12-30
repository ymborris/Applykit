import { PDFDocument, rgb, type PDFFont } from 'pdf-lib';
import { blobFromBytes } from '@/lib/blob';
import { embedPdfFonts, sanitizePdfText } from '@/lib/pdf-font';

export type TextPdfOptions = {
  title: string;
  pages: string[];
  pageWidth?: number;
  pageHeight?: number;
  fontSize?: number;
};

export function wrapPdfText(font: PDFFont, value: string, size: number, maxWidth: number) {
  const paragraphs = sanitizePdfText(value).split('\n');
  const lines: string[] = [];
  for (const paragraph of paragraphs) {
    if (!paragraph.trim()) { lines.push(''); continue; }
    const words = paragraph.trim().split(/\s+/);
    let line = '';
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (line && font.widthOfTextAtSize(candidate, size) > maxWidth) {
        lines.push(line);
        line = word;
      } else line = candidate;
      while (font.widthOfTextAtSize(line, size) > maxWidth && line.length > 1) {
        let split = line.length - 1;
        while (split > 1 && font.widthOfTextAtSize(line.slice(0, split), size) > maxWidth) split -= 1;
        lines.push(line.slice(0, split));
        line = line.slice(split);
      }
    }
    if (line) lines.push(line);
  }
  return lines.length ? lines : [''];
}

/** Create a readable, browser-local text PDF without uploading its contents. */
export async function createTextPdf(options: TextPdfOptions): Promise<Blob> {
  if (!options.pages.length) throw new Error('A PDF needs at least one page of text.');
  const width = options.pageWidth ?? 595.28;
  const height = options.pageHeight ?? 841.89;
  const fontSize = options.fontSize ?? 11;
  if (fontSize < 7 || fontSize > 24) throw new Error('PDF font size must be between 7 and 24.');
  const document = await PDFDocument.create();
  document.setTitle(options.title);
  document.setProducer('ApplyKit browser-local PDF tool');
  const { regular, bold } = await embedPdfFonts(document, options.pages.join('\n'));
  const margin = 42;
  const lineHeight = fontSize + 5;
  let page = document.addPage([width, height]);
  let y = height - margin;
  const newPage = () => {
    page = document.addPage([width, height]);
    y = height - margin;
  };
  options.pages.forEach((text, pageIndex) => {
    if (pageIndex > 0) newPage();
    const heading = `Page ${pageIndex + 1}`;
    page.drawText(heading, { x: margin, y: y - 12, size: 9, font: bold, color: rgb(0.35, 0.38, 0.48) });
    y -= 30;
    const lines = wrapPdfText(regular, text, fontSize, width - margin * 2);
    for (const line of lines) {
      if (y - lineHeight < margin) newPage();
      page.drawText(line || ' ', { x: margin, y: y - fontSize, size: fontSize, font: regular, color: rgb(0.09, 0.14, 0.24) });
      y -= lineHeight;
    }
  });
  return blobFromBytes(await document.save());
}
