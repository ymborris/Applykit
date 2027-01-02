import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage, type RGB } from 'pdf-lib';
import type { Profile } from '@/lib/profile';
import { profileToText } from '@/lib/profile';
import { getCvDocumentData, type CvDocumentData, type CvSection } from '@/lib/cv-document';
import { getCvTemplateDefinition, type CvTemplate, type CvTemplateDefinition } from '@/lib/cv-templates';
import { blobFromBytes } from '@/lib/blob';
import { embedPdfFonts, sanitizePdfText, type PdfFontBytes } from '@/lib/pdf-font';

const ink = rgb(0.09, 0.14, 0.24);
const muted = rgb(0.35, 0.40, 0.50);
const line = rgb(0.72, 0.76, 0.84);
const accents = {
  violet: rgb(0.34, 0.34, 0.84),
  blue: rgb(0.16, 0.42, 0.72),
  green: rgb(0.10, 0.48, 0.38),
  navy: rgb(0.10, 0.16, 0.30),
  orange: rgb(0.72, 0.38, 0.12),
  gray: rgb(0.42, 0.46, 0.54),
} as const satisfies Record<string, RGB>;
const sidebarTints = {
  violet: rgb(0.94, 0.94, 1),
  blue: rgb(0.93, 0.97, 1),
  green: rgb(0.93, 0.98, 0.96),
  navy: rgb(0.94, 0.95, 0.98),
  orange: rgb(1, 0.96, 0.91),
  gray: rgb(0.96, 0.97, 0.98),
} as const satisfies Record<string, RGB>;

export type ProfilePdfOptions = {
  template?: CvTemplate;
  fontBytes?: PdfFontBytes;
};

/** Section headings follow the regional convention of each design. */
function sectionTitleFor(definition: CvTemplateDefinition, section: CvSection): string {
  switch (definition.layout) {
    case 'europass':
      return section.id === 'summary' ? 'About me'
        : section.id === 'experience' ? 'Work experience'
        : section.id === 'education' ? 'Education and training'
        : 'Skills and competences';
    case 'statement':
      return section.id === 'summary' ? 'PERSONAL STATEMENT' : section.title;
    case 'competency':
      return section.id === 'skills' ? 'CORE COMPETENCIES' : section.title;
    default:
      return section.title;
  }
}

function skillItems(text: string): string[] {
  return text.split(/[\n·,;]+/).map((item) => item.trim()).filter(Boolean);
}

export async function createProfilePdf(profile: Profile, mode: 'cv' | 'cover-letter', options: ProfilePdfOptions = {}): Promise<Blob> {
  const template = options.template ?? 'classic';
  const definition = getCvTemplateDefinition(template);
  const document = await PDFDocument.create();
  document.setTitle(mode === 'cv' ? `${profile.fullName || 'CV'} — ApplyKit` : 'Cover letter — ApplyKit');
  document.setProducer('ApplyKit browser-local document tool');
  const text = profileToText(profile, mode);

  // Serif designs use the standard Times fonts for WinAnsi-safe text so the
  // regional serif conventions render genuinely differently; any Unicode
  // content falls back to the embedded sans face so no character is dropped.
  const asciiOnly = !/[^\x09\x0A\x20-\x7E]/.test(text);
  let regular: PDFFont;
  let bold: PDFFont;
  if (definition.font === 'serif' && asciiOnly) {
    regular = await document.embedFont(StandardFonts.TimesRoman);
    bold = await document.embedFont(StandardFonts.TimesRomanBold);
  } else {
    const embedded = await embedPdfFonts(document, text, { fontBytes: options.fontBytes });
    regular = embedded.regular;
    bold = embedded.bold;
  }

  const paper = definition.paper === 'letter' ? { width: 612, height: 792 } : { width: 595.28, height: 841.89 };
  const pageWidth = paper.width;
  const pageHeight = paper.height;
  const margin = definition.margin;
  const accent = accents[definition.accent];
  const tint = sidebarTints[definition.accent];
  const layout = definition.layout;
  const twoColumn = layout === 'sidebar' || layout === 'compact';
  const sidebar = layout === 'sidebar';
  const textX = sidebar ? 178 : margin;
  const contentWidth = pageWidth - textX - margin;
  const sideX = layout === 'compact' ? margin + contentWidth * 0.64 + 14 : 24;
  const sideWidth = layout === 'compact' ? contentWidth * 0.32 : 105;

  let page!: PDFPage;
  let y = pageHeight - margin;
  let sideY = pageHeight - margin;

  function newPage() {
    page = document.addPage([pageWidth, pageHeight]);
    y = pageHeight - margin;
    sideY = pageHeight - margin;
    decorate();
  }

  function decorate() {
    if (sidebar) {
      page.drawRectangle({ x: 0, y: 0, width: 145, height: pageHeight, color: tint });
      page.drawRectangle({ x: 145, y: 0, width: 3, height: pageHeight, color: accent });
      page.drawText('APPLYKIT', { x: 24, y: pageHeight - 48, size: 10, font: bold, color: accent });
    } else if (layout === 'bold') {
      page.drawRectangle({ x: margin, y: pageHeight - 26, width: contentWidth, height: 8, color: accent });
    } else if (layout === 'europass') {
      page.drawRectangle({ x: margin, y: pageHeight - 22, width: contentWidth, height: 3, color: accent });
    } else if (layout === 'compact') {
      page.drawLine({
        start: { x: margin + contentWidth * 0.64 + 7, y: margin },
        end: { x: margin + contentWidth * 0.64 + 7, y: pageHeight - margin },
        thickness: 0.8, color: line,
      });
    } else if (layout === 'statement' || layout === 'executive' || layout === 'classic') {
      page.drawRectangle({ x: margin, y: pageHeight - 32, width: contentWidth, height: layout === 'executive' ? 1.2 : 0.8, color: layout === 'classic' ? line : accent });
    } else if (layout !== 'minimal' && layout !== 'ats') {
      page.drawRectangle({ x: margin, y: pageHeight - 34, width: contentWidth, height: 3, color: accent });
    }
  }

  newPage();

  function newPageIfNeeded(height: number, column: 'main' | 'side' = 'main') {
    if (column === 'side') {
      if (sideY - height < margin) newPage();
    } else if (y - height < margin) newPage();
  }

  function writeLine(
    value: string,
    size = 11,
    isBold = false,
    color: RGB = ink,
    gap = 5,
    column: 'main' | 'side' = 'main',
    align: 'left' | 'center' | 'right' = 'left',
  ) {
    const font = isBold ? bold : regular;
    const width = column === 'side' ? sideWidth : contentWidth;
    const lines = wrapLine(font, value, size, width);
    for (const output of lines) {
      newPageIfNeeded(size + gap, column);
      const lineY = column === 'side' ? sideY : y;
      const textWidth = font.widthOfTextAtSize(output || ' ', size);
      const x = column === 'side' ? sideX
        : align === 'center' ? margin + (contentWidth - textWidth) / 2
        : align === 'right' ? pageWidth - margin - textWidth
        : textX;
      page.drawText(output || ' ', { x, y: lineY - size, size, font, color });
      if (column === 'side') sideY -= size + gap;
      else y -= size + gap;
    }
  }

  function writeParagraph(value: string, size = 11, gap = 7, column: 'main' | 'side' = 'main', color: RGB = ink) {
    for (const paragraph of sanitizePdfText(value).split('\n')) {
      if (!paragraph.trim()) {
        if (column === 'side') sideY -= 7;
        else y -= 7;
        continue;
      }
      writeLine(paragraph, size, false, color, gap, column);
    }
  }

  function drawRule(color: RGB, thickness = 1, column: 'main' | 'side' = 'main') {
    newPageIfNeeded(thickness + 4, column);
    const ruleY = (column === 'side' ? sideY : y) + 2;
    page.drawLine({
      start: { x: column === 'side' ? sideX : textX, y: ruleY },
      end: { x: column === 'side' ? sideX + sideWidth : textX + contentWidth, y: ruleY },
      thickness, color,
    });
    if (column === 'side') sideY -= 8;
    else y -= 8;
  }

  /** Bordered label/value table in the Europass personal-information convention. */
  function writeInfoTable(pairs: Array<{ label: string; value: string }>) {
    const labelWidth = 118;
    const rowPadding = 6;
    const size = 10.5;
    for (const pair of pairs) {
      if (!pair.value) continue;
      const valueLines = wrapLine(regular, pair.value, size, contentWidth - labelWidth - 12);
      const rowHeight = Math.max(size + rowPadding * 2, valueLines.length * (size + 3) + rowPadding * 2);
      newPageIfNeeded(rowHeight + 2);
      const top = y;
      page.drawRectangle({ x: textX, y: top - rowHeight, width: contentWidth, height: rowHeight, borderColor: line, borderWidth: 0.8 });
      page.drawLine({ start: { x: textX + labelWidth, y: top }, end: { x: textX + labelWidth, y: top - rowHeight }, thickness: 0.8, color: line });
      page.drawText(sanitizePdfText(pair.label), { x: textX + 6, y: top - rowPadding - size, size, font: bold, color: muted });
      let valueY = top - rowPadding - size;
      for (const valueLine of valueLines) {
        page.drawText(valueLine, { x: textX + labelWidth + 6, y: valueY, size, font: regular, color: ink });
        valueY -= size + 3;
      }
      y -= rowHeight + 2;
    }
    y -= 8;
  }

  /** Shaded-header section table in the Europass structured convention. */
  function writeSectionTable(title: string, body: string) {
    const rowPadding = 6;
    const size = 10.5;
    const headerHeight = size + rowPadding * 2;
    newPageIfNeeded(headerHeight + 2);
    const headerTop = y;
    page.drawRectangle({ x: textX, y: headerTop - headerHeight, width: contentWidth, height: headerHeight, color: tint, borderColor: line, borderWidth: 0.8 });
    page.drawText(sanitizePdfText(title), { x: textX + 6, y: headerTop - rowPadding - size, size, font: bold, color: accent });
    y -= headerHeight + 2;

    const bodyLines: string[] = [];
    for (const paragraph of sanitizePdfText(body).split('\n')) {
      if (!paragraph.trim()) { bodyLines.push(''); continue; }
      bodyLines.push(...wrapLine(regular, paragraph, size, contentWidth - 12));
    }
    for (let index = 0; index < bodyLines.length; index += 1) {
      const value = bodyLines[index];
      const lineHeight = size + 3 + rowPadding;
      newPageIfNeeded(lineHeight + 2);
      const top = y;
      const rowHeight = size + rowPadding * 2;
      page.drawRectangle({ x: textX, y: top - rowHeight, width: contentWidth, height: rowHeight, borderColor: line, borderWidth: 0.8 });
      if (value) page.drawText(value, { x: textX + 6, y: top - rowPadding - size, size, font: regular, color: ink });
      y -= rowHeight + 2;
      if (value === '') y += 4;
    }
    y -= 6;
  }

  /** Two-column keyword grid in the Canadian Core Competencies convention. */
  function writeCompetencyGrid(items: string[]) {
    const size = 10.5;
    const columnWidth = contentWidth / 2;
    const half = Math.ceil(items.length / 2);
    const left = items.slice(0, half);
    const right = items.slice(half);
    for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
      newPageIfNeeded(size + 6);
      const baseY = y - size;
      if (left[index]) {
        page.drawText('•', { x: textX + 2, y: baseY, size, font: bold, color: accent });
        page.drawText(sanitizePdfText(left[index]), { x: textX + 12, y: baseY, size, font: regular, color: ink });
      }
      if (right[index]) {
        page.drawText('•', { x: textX + columnWidth + 2, y: baseY, size, font: bold, color: accent });
        page.drawText(sanitizePdfText(right[index]), { x: textX + columnWidth + 12, y: baseY, size, font: regular, color: ink });
      }
      y -= size + 6;
    }
    y -= 4;
  }

  function writeSection(section: CvSection, column: 'main' | 'side' = 'main') {
    const sectionSize = column === 'side' ? 9 : definition.sectionSize;
    const bodySize = column === 'side' ? 9 : 10.5;
    const title = sectionTitleFor(definition, section);
    if (layout === 'europass' && column === 'main') {
      writeSectionTable(title, section.text);
      return;
    }
    if (column === 'main') y -= layout === 'minimal' ? 10 : 6;
    else sideY -= 8;
    if (layout === 'timeline' && column === 'main') {
      newPageIfNeeded(sectionSize + 10);
      page.drawRectangle({ x: textX, y: y - sectionSize + 2, width: 3, height: sectionSize + 4, color: accent });
      writeLine(title, sectionSize, true, muted, 5, column);
      writeParagraph(section.text, bodySize, 5, column);
      return;
    }
    if (layout === 'minimal' && column === 'main') {
      writeLine(title.toLowerCase(), sectionSize, false, muted, 6, column);
      writeParagraph(section.text, bodySize, 7, column);
      return;
    }
    writeLine(title, sectionSize, true, muted, 5, column);
    writeParagraph(section.text, bodySize, definition.layout === 'minimal' ? 7 : 5, column);
  }

  function renderCvHeader(data: CvDocumentData) {
    const centered = layout === 'clean' || layout === 'classic' || layout === 'statement';
    const align = centered ? 'center' : 'left';
    writeLine(data.name, definition.nameSize, true, ink, 8, 'main', align);
    if (layout === 'timeline' || layout === 'bold') {
      page.drawRectangle({ x: textX, y: y + 4, width: Math.min(110, contentWidth), height: 3, color: accent });
      y -= 8;
    }
    if (layout === 'executive') {
      drawRule(accent, 1.4);
      drawRule(accent, 0.8);
    }
    if (data.headline) writeLine(data.headline, definition.headlineSize, false, muted, 6, 'main', align);
    if (data.secondaryProfession && layout !== 'ats' && layout !== 'competency') writeParagraph(data.secondaryProfession, 10, 5, 'main', muted);
    if (data.contact && !twoColumn) writeParagraph(data.contact, 10, 6, 'main', muted);
    if (layout === 'minimal' && data.contact) drawRule(line, 0.8);
  }

  function renderCvBody(data: CvDocumentData) {
    if (layout === 'europass') {
      writeInfoTable([
        { label: 'Name', value: data.name },
        { label: 'Location', value: profile.location },
        { label: 'Email', value: profile.email },
        { label: 'Phone', value: profile.phone },
      ]);
      const ordered: CvSection[] = [];
      const byId = new Map(data.sections.map((section) => [section.id, section] as const));
      if (byId.get('summary')) ordered.push(byId.get('summary')!);
      if (byId.get('experience')) ordered.push(byId.get('experience')!);
      if (byId.get('education')) ordered.push(byId.get('education')!);
      if (byId.get('skills')) ordered.push(byId.get('skills')!);
      ordered.forEach((section) => writeSection(section));
      return;
    }
    if (layout === 'competency') {
      const skills = data.sections.find((section) => section.id === 'skills');
      if (skills) {
        y -= 4;
        writeLine('CORE COMPETENCIES', definition.sectionSize, true, muted, 6);
        writeCompetencyGrid(skillItems(skills.text));
      }
      data.sections.filter((section) => section.id !== 'skills').forEach((section) => writeSection(section));
      return;
    }
    if (twoColumn) {
      const sideSections = sidebar
        ? data.sections.filter((section) => section.id === 'skills' || section.id === 'education')
        : data.sections.filter((section) => section.id === 'skills' || section.id === 'education');
      const mainSections = data.sections.filter((section) => !sideSections.includes(section));
      if (layout === 'compact') {
        // Dense grid: experience and profile flow in the main column while a
        // vertical divider separates the skills/education/contact column.
        mainSections.forEach((section) => writeSection(section));
        if (data.contact) {
          writeLine('CONTACT', 9, true, muted, 5, 'side');
          writeParagraph(data.contact, 9, 5, 'side');
        }
        sideSections.forEach((section) => writeSection(section, 'side'));
      } else {
        mainSections.forEach((section) => writeSection(section));
        if (data.contact) {
          sideY -= 8;
          writeLine('CONTACT', 9, true, muted, 5, 'side');
          writeParagraph(data.contact, 9, 5, 'side');
        }
        sideSections.forEach((section) => writeSection(section, 'side'));
      }
      return;
    }
    data.sections.forEach((section) => writeSection(section));
    if (layout === 'clean' && data.sections.length) drawRule(line, 0.8);
  }

  if (mode === 'cv') {
    const data = getCvDocumentData(profile);
    renderCvHeader(data);
    renderCvBody(data);
  } else {
    const lines = text.split('\n');
    lines.forEach((line, index) => {
      const isName = index === 0 && Boolean(profile.fullName);
      const isSection = /^(PROFILE|PERSONAL STATEMENT|EXPERIENCE|SKILLS|EDUCATION|Re:)/.test(line);
      if (isName) {
        writeLine(line, definition.nameSize, true, ink, 8, 'main', definition.font === 'serif' ? 'center' : 'left');
      } else if (isSection && line === line.toUpperCase()) {
        y -= template === 'compact' ? 2 : 5;
        writeLine(line, definition.sectionSize, true, muted, 5);
      } else {
        writeParagraph(line, 11, definition.layout === 'minimal' ? 7 : 5);
      }
    });
  }

  return blobFromBytes(await document.save());
}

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
