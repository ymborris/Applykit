import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import type { Profile } from '@/lib/profile';
import { profileToText } from '@/lib/profile';
import { blobFromBytes } from '@/lib/blob';

const ink = rgb(0.09, 0.14, 0.24);
const muted = rgb(0.35, 0.40, 0.50);

function pdfSafeText(value: string): string {
  return value
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u2022]/g, '-')
    .replace(/\r/g, '')
    .replace(/[^\x09\x0A\x20-\xFF]/g, '?');
}

export type ProfilePdfOptions = { template?: 'classic' | 'modern' | 'compact' };

export async function createProfilePdf(profile: Profile, mode: 'cv' | 'cover-letter', options: ProfilePdfOptions = {}): Promise<Blob> {
  const template = options.template ?? 'classic';
  const document = await PDFDocument.create();
  document.setTitle(mode === 'cv' ? `${profile.fullName || 'CV'} — ApplyKit` : `Cover letter — ApplyKit`);
  document.setProducer('ApplyKit browser-local document tool');
  const regular = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);
  const pageWidth = 595.28;
  const pageHeight = 841.89;
  const margin = template === 'compact' ? 42 : template === 'modern' ? 58 : 52;
  let page = document.addPage([pageWidth, pageHeight]);
  let y = pageHeight - margin;

  function newPageIfNeeded(height: number) {
    if (y - height < margin) {
      page = document.addPage([pageWidth, pageHeight]);
      y = pageHeight - margin;
    }
  }

  function writeLine(text: string, size = 11, isBold = false, color = ink, gap = 5) {
    const font = isBold ? bold : regular;
    const safe = pdfSafeText(text);
    const words = safe.split(/\s+/).filter(Boolean);
    const lines: string[] = [];
    let line = '';
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (line && font.widthOfTextAtSize(candidate, size) > pageWidth - margin * 2) {
        lines.push(line);
        line = word;
      } else {
        line = candidate;
      }
    }
    if (line) lines.push(line);
    if (lines.length === 0) lines.push('');
    for (const output of lines) {
      newPageIfNeeded(size + gap);
      page.drawText(output, { x: margin, y: y - size, size, font, color });
      y -= size + gap;
    }
  }

  function writeParagraph(text: string, size = 11, gap = 7) {
    const paragraphs = pdfSafeText(text).split('\n');
    for (const paragraph of paragraphs) {
      if (!paragraph.trim()) {
        y -= 7;
        continue;
      }
      writeLine(paragraph, size, false, ink, gap);
    }
  }

  const text = profileToText(profile, mode);
  const lines = text.split('\n');
  lines.forEach((line, index) => {
    const isName = index === 0 && Boolean(profile.fullName);
    const isSection = /^(PROFILE|EXPERIENCE|SKILLS|EDUCATION|Re:)/.test(line);
    if (isName) {
      writeLine(line, template === 'modern' ? 28 : template === 'compact' ? 22 : 25, true, ink, 8);
    } else if (isSection && line === line.toUpperCase()) {
      y -= template === 'compact' ? 2 : 5;
      writeLine(line, template === 'modern' ? 11 : 10, true, muted, 5);
    } else if (index === 1 && mode === 'cv' && (profile.headline || profile.profession)) {
      writeLine(line, template === 'modern' ? 14 : 13, false, muted, 7);
    } else {
      writeParagraph(line, 11, 5);
    }
  });

  return blobFromBytes(await document.save());
}
