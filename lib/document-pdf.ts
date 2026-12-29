import { PDFDocument, rgb, type PDFPage, type PDFFont } from 'pdf-lib';
import type { Profile } from '@/lib/profile';
import { profileToText } from '@/lib/profile';
import type { CvTemplate } from '@/lib/cv-templates';
import { blobFromBytes } from '@/lib/blob';
import { embedPdfFonts, sanitizePdfText, type PdfFontBytes } from '@/lib/pdf-font';

const ink = rgb(0.09, 0.14, 0.24);
const muted = rgb(0.35, 0.40, 0.50);
const accent = rgb(0.34, 0.34, 0.84);
const sidebar = rgb(0.94, 0.94, 1);

export type ProfilePdfOptions = {
  template?: CvTemplate;
  fontBytes?: PdfFontBytes;
};

const pageWidth = 595.28;
const pageHeight = 841.89;

function wrapLine(font: PDFFont, value: string, size: number, maxWidth: number): string[] {
  const words = sanitizePdfText(value).split(/\s+/).filter(Boolean);
  if (!words.length) return [''];
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (line && font.widthOfTextAtSize(candidate, size) > maxWidth) {
      lines.push(line);
      line = word;
    } else line = candidate;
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

export async function createProfilePdf(profile: Profile, mode: 'cv' | 'cover-letter', options: ProfilePdfOptions = {}): Promise<Blob> {
  const template = options.template ?? 'classic';
  const document = await PDFDocument.create();
  document.setTitle(mode === 'cv' ? `${profile.fullName || 'CV'} — ApplyKit` : 'Cover letter — ApplyKit');
  document.setProducer('ApplyKit browser-local document tool');
  const text = profileToText(profile, mode);
  const { regular, bold } = await embedPdfFonts(document, text, { fontBytes: options.fontBytes });

  const settings = {
    classic: { margin: 52, nameSize: 25, sectionSize: 10, headlineSize: 13, sidebar: false },
    modern: { margin: 58, nameSize: 28, sectionSize: 11, headlineSize: 14, sidebar: false },
    compact: { margin: 42, nameSize: 22, sectionSize: 10, headlineSize: 13, sidebar: false },
    'modern-sidebar': { margin: 48, nameSize: 25, sectionSize: 11, headlineSize: 13, sidebar: true },
    'modern-bold': { margin: 52, nameSize: 31, sectionSize: 12, headlineSize: 15, sidebar: false },
    'modern-clean': { margin: 66, nameSize: 25, sectionSize: 10, headlineSize: 13, sidebar: false },
  }[template];
  const textX = settings.sidebar ? 178 : settings.margin;
  const contentWidth = pageWidth - textX - settings.margin;
  let page: PDFPage;
  let y = pageHeight - settings.margin;

  function decorate(target: PDFPage) {
    if (settings.sidebar) {
      target.drawRectangle({ x: 0, y: 0, width: 145, height: pageHeight, color: sidebar });
      target.drawRectangle({ x: 145, y: 0, width: 3, height: pageHeight, color: accent });
      target.drawText('APPLYKIT', { x: 24, y: pageHeight - 48, size: 10, font: bold, color: accent });
    } else if (template === 'modern-bold') {
      target.drawRectangle({ x: settings.margin, y: pageHeight - 30, width: contentWidth, height: 7, color: accent });
    } else if (template === 'modern' || template === 'modern-clean') {
      target.drawRectangle({ x: settings.margin, y: pageHeight - 38, width: contentWidth, height: template === 'modern' ? 4 : 2, color: accent });
    }
  }
  function addPage() {
    page = document.addPage([pageWidth, pageHeight]);
    decorate(page);
    y = pageHeight - settings.margin;
  }
  addPage();

  function newPageIfNeeded(height: number) {
    if (y - height < settings.margin) addPage();
  }

  function writeLine(value: string, size = 11, isBold = false, color = ink, gap = 5) {
    const font = isBold ? bold : regular;
    const lines = wrapLine(font, value, size, contentWidth);
    for (const output of lines) {
      newPageIfNeeded(size + gap);
      page.drawText(output || ' ', { x: textX, y: y - size, size, font, color });
      y -= size + gap;
    }
  }

  function writeParagraph(value: string, size = 11, gap = 7) {
    for (const paragraph of sanitizePdfText(value).split('\n')) {
      if (!paragraph.trim()) { y -= 7; continue; }
      writeLine(paragraph, size, false, ink, gap);
    }
  }

  const lines = text.split('\n');
  lines.forEach((line, index) => {
    const isName = index === 0 && Boolean(profile.fullName);
    const isSection = /^(PROFILE|EXPERIENCE|SKILLS|EDUCATION|Re:)/.test(line);
    if (isName) {
      writeLine(line, settings.nameSize, true, ink, 8);
      if (template === 'modern-bold' || template === 'modern-sidebar') {
        page.drawRectangle({ x: textX, y: y + 2, width: Math.min(100, contentWidth), height: 3, color: accent });
      }
    } else if (isSection && line === line.toUpperCase()) {
      y -= template === 'compact' ? 2 : 5;
      writeLine(line, settings.sectionSize, true, muted, 5);
    } else if (index === 1 && mode === 'cv' && (profile.headline || profile.profession)) {
      writeLine(line, settings.headlineSize, false, muted, 7);
    } else {
      writeParagraph(line, 11, template === 'modern-clean' ? 7 : 5);
    }
  });

  return blobFromBytes(await document.save());
}
