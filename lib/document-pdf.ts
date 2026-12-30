import { PDFDocument, rgb, type PDFPage, type PDFFont } from 'pdf-lib';
import type { Profile } from '@/lib/profile';
import { profileToText } from '@/lib/profile';
import { getCvDocumentData, type CvSection } from '@/lib/cv-document';
import { getCvTemplateDefinition, type CvTemplate } from '@/lib/cv-templates';
import { blobFromBytes } from '@/lib/blob';
import { embedPdfFonts, sanitizePdfText, type PdfFontBytes } from '@/lib/pdf-font';

const ink = rgb(0.09, 0.14, 0.24);
const muted = rgb(0.35, 0.40, 0.50);
const accents = {
  violet: rgb(0.34, 0.34, 0.84),
  blue: rgb(0.16, 0.42, 0.72),
  green: rgb(0.10, 0.48, 0.38),
  navy: rgb(0.10, 0.16, 0.30),
  orange: rgb(0.72, 0.38, 0.12),
  gray: rgb(0.42, 0.46, 0.54),
} as const;
const sidebarTints = {
  violet: rgb(0.94, 0.94, 1),
  blue: rgb(0.93, 0.97, 1),
  green: rgb(0.93, 0.98, 0.96),
  navy: rgb(0.94, 0.95, 0.98),
  orange: rgb(1, 0.96, 0.91),
  gray: rgb(0.96, 0.97, 0.98),
} as const;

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

  const definition = getCvTemplateDefinition(template);
  const settings = {
    margin: definition.margin,
    nameSize: definition.nameSize,
    sectionSize: definition.sectionSize,
    headlineSize: definition.headlineSize,
    sidebar: definition.layout === 'sidebar',
  };
  const accent = accents[definition.accent];
  const sidebar = sidebarTints[definition.accent];
  const textX = settings.sidebar ? 178 : settings.margin;
  const contentWidth = pageWidth - textX - settings.margin;
  const sideX = 24;
  const sideWidth = 105;
  let page!: PDFPage;
  let y = pageHeight - settings.margin;
  let sideY = pageHeight - 76;

  function decorate(target: PDFPage) {
    if (settings.sidebar) {
      target.drawRectangle({ x: 0, y: 0, width: 145, height: pageHeight, color: sidebar });
      target.drawRectangle({ x: 145, y: 0, width: 3, height: pageHeight, color: accent });
      target.drawText('APPLYKIT', { x: sideX, y: pageHeight - 48, size: 10, font: bold, color: accent });
    } else if (definition.layout === 'bold' || definition.layout === 'editorial') {
      target.drawRectangle({ x: settings.margin, y: pageHeight - 30, width: contentWidth, height: definition.layout === 'editorial' ? 4 : 7, color: accent });
    } else if (definition.layout !== 'compact') {
      target.drawRectangle({ x: settings.margin, y: pageHeight - 38, width: contentWidth, height: definition.layout === 'executive' ? 2 : 3, color: accent });
    }
  }
  function addPage() {
    page = document.addPage([pageWidth, pageHeight]);
    decorate(page);
    y = pageHeight - settings.margin;
    sideY = pageHeight - 76;
  }
  addPage();

  function newPageIfNeeded(height: number, column: 'main' | 'side' = 'main') {
    if (column === 'side') {
      if (sideY - height < settings.margin) addPage();
    } else if (y - height < settings.margin) addPage();
  }

  function writeLine(value: string, size = 11, isBold = false, color = ink, gap = 5, column: 'main' | 'side' = 'main') {
    const font = isBold ? bold : regular;
    const width = column === 'side' ? sideWidth : contentWidth;
    const lines = wrapLine(font, value, size, width);
    for (const output of lines) {
      newPageIfNeeded(size + gap, column);
      const lineY = column === 'side' ? sideY : y;
      page.drawText(output || ' ', {
        x: column === 'side' ? sideX : textX,
        y: lineY - size,
        size, font, color,
      });
      if (column === 'side') sideY -= size + gap;
      else y -= size + gap;
    }
  }

  function writeParagraph(value: string, size = 11, gap = 7, column: 'main' | 'side' = 'main') {
    for (const paragraph of sanitizePdfText(value).split('\n')) {
      if (!paragraph.trim()) {
        if (column === 'side') sideY -= 7;
        else y -= 7;
        continue;
      }
      writeLine(paragraph, size, false, ink, gap, column);
    }
  }

  function writeSection(section: CvSection, column: 'main' | 'side' = 'main') {
    const sectionSize = column === 'side' ? 9 : settings.sectionSize;
    const bodySize = column === 'side' ? 9 : 11;
    if (column === 'main') y -= template === 'compact' ? 2 : 5;
    else sideY -= 8;
    writeLine(section.title, sectionSize, true, muted, 5, column);
    writeParagraph(section.text, bodySize, definition.layout === 'minimal' ? 7 : 5, column);
  }

  if (mode === 'cv') {
    const data = getCvDocumentData(profile);
    writeLine(data.name, settings.nameSize, true, ink, 8);
    if (definition.layout === 'bold' || settings.sidebar) {
      page.drawRectangle({ x: textX, y: y + 2, width: Math.min(100, contentWidth), height: 3, color: accent });
    }
    if (data.headline) writeLine(data.headline, settings.headlineSize, false, muted, 7);
    if (data.secondaryProfession) writeParagraph(data.secondaryProfession, 10, 5);
    if (data.contact && !settings.sidebar) writeParagraph(data.contact, 10, 6);

    const sideSections = settings.sidebar ? data.sections.filter((section) => section.id === 'skills' || section.id === 'education') : [];
    const mainSections = settings.sidebar ? data.sections.filter((section) => !sideSections.includes(section)) : data.sections;
    mainSections.forEach((section) => writeSection(section));
    if (settings.sidebar) {
      if (data.contact) {
        sideY -= 8;
        writeLine('CONTACT', 9, true, muted, 5, 'side');
        writeParagraph(data.contact, 9, 5, 'side');
      }
      sideSections.forEach((section) => writeSection(section, 'side'));
    }
  } else {
    const lines = text.split('\n');
    lines.forEach((line, index) => {
      const isName = index === 0 && Boolean(profile.fullName);
      const isSection = /^(PROFILE|EXPERIENCE|SKILLS|EDUCATION|Re:)/.test(line);
      if (isName) {
        writeLine(line, settings.nameSize, true, ink, 8);
      } else if (isSection && line === line.toUpperCase()) {
        y -= template === 'compact' ? 2 : 5;
        writeLine(line, settings.sectionSize, true, muted, 5);
      } else {
        writeParagraph(line, 11, definition.layout === 'minimal' ? 7 : 5);
      }
    });
  }

  return blobFromBytes(await document.save());
}
