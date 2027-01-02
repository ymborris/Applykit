import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  ImageRun,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import {
  analyzeOcrPageLayout,
  layoutToText,
  type OcrLayoutTableBlock,
  type OcrLine,
  type OcrWord,
  type OcrPageLayout,
} from '@/lib/ocr-layout';
import type { OcrPage, OcrResult } from '@/lib/ocr';
import type { VisualPageAnalysis } from '@/lib/visual-migration';
import type { VisualRegion } from '@/lib/ocr-layout';

export type { OcrPageLayout } from '@/lib/ocr-layout';

const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

const BASE_STYLES = {
  default: {
    document: { run: { font: 'Calibri', size: 22 } },
    heading1: { run: { font: 'Calibri', size: 34, bold: true }, paragraph: { spacing: { after: 160 } } },
    heading2: { run: { font: 'Calibri', size: 28, bold: true }, paragraph: { spacing: { after: 120 } } },
  },
};

function cleanEditedLine(line: string): string {
  return line.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trimEnd();
}

const EDITED_COLUMN_WIDTH = 220;
const EDITED_LINE_HEIGHT = 14;

function wordsFromEditedLine(text: string, y: number, height: number): OcrWord[] {
  // Tab-separated text (e.g. table rows from the structured text export) is
  // rebuilt as synthetic columns so table detection survives proofreading.
  const chunks = text.split('\t');
  const words: OcrWord[] = [];
  chunks.forEach((chunk, chunkIndex) => {
    const base = chunkIndex * EDITED_COLUMN_WIDTH;
    let cursor = base;
    for (const part of chunk.split(/\s+/).filter(Boolean)) {
      const width = Math.max(6, part.length * 6);
      words.push({ text: part, confidence: 100, bbox: { x0: cursor, y0: y, x1: cursor + width, y1: y + height } });
      cursor += width + 3;
    }
  });
  return words;
}

/**
 * Rebuilds analysis input from proofread text when per-word geometry is gone
 * (the proofreader edits plain text). Line-per-row keeps the user's breaks;
 * lines matching a detected heading keep their larger size, and tabs rebuild
 * table columns.
 */
export function syntheticLinesFromText(text: string, options: { headings?: Set<string> } = {}): OcrLine[] {
  const headings = options.headings;
  const lines: OcrLine[] = [];
  let y = 0;
  for (const raw of text.replace(/\r\n?/g, '\n').split('\n')) {
    const line = cleanEditedLine(raw).trim();
    if (!line) {
      y += EDITED_LINE_HEIGHT / 2;
      continue;
    }
    const isHeading = Boolean(headings?.has(line.toLowerCase()));
    const height = isHeading ? Math.round(EDITED_LINE_HEIGHT * 1.4) : EDITED_LINE_HEIGHT - 2;
    const words = wordsFromEditedLine(line, y, height);
    if (!words.length) {
      y += EDITED_LINE_HEIGHT;
      continue;
    }
    lines.push({
      text: line,
      confidence: 100,
      bbox: {
        x0: words[0].bbox.x0,
        y0: y,
        x1: words[words.length - 1].bbox.x1,
        y1: y + height,
      },
      words,
      kind: 'text',
    });
    y += EDITED_LINE_HEIGHT + (isHeading ? 4 : 0);
  }
  return lines;
}

/** Heading strings detected from the page's original geometry (for edited text). */
export function originalHeadingTexts(page: OcrPage): Set<string> {
  if (!page.lines?.length) return new Set();
  const layout = analyzeOcrPageLayout(page.lines, page.width ?? 612, page.height ?? 792);
  return new Set(layout.blocks
    .flatMap((block) => block.kind === 'text' && block.heading ? block.lines : [])
    .map((line) => line.trim().toLowerCase()));
}

function sourceLinesForPage(page: OcrPage): OcrLine[] {
  if (page.edited) return syntheticLinesFromText(page.text, { headings: originalHeadingTexts(page) });
  if (page.lines?.length) return page.lines;
  return syntheticLinesFromText(page.text);
}

/** Layout preview for the proofreader: structure, artifacts, confidence input. */
export function previewOcrPageLayout(page: OcrPage): OcrPageLayout {
  return analyzeOcrPageLayout(sourceLinesForPage(page), page.width ?? 612, page.height ?? 792);
}

export type DocxItem = { y0: number; node: Paragraph | Table };

function textParagraph(text: string): Paragraph {
  return new Paragraph({ children: [new TextRun({ text: text || ' ' })] });
}

function headingParagraph(text: string): Paragraph {
  const heading = text.length <= 60 ? HeadingLevel.HEADING_1 : HeadingLevel.HEADING_2;
  return new Paragraph({ text, heading });
}

function labelValueParagraphs(label: string, value: string): Paragraph[] {
  return [
    new Paragraph({ children: [new TextRun({ text: `${label}:`, bold: true })] }),
    textParagraph(value),
  ];
}

function buildOcrTable(block: OcrLayoutTableBlock): Table {
  const cellWidth = Math.max(8, Math.floor(100 / Math.max(1, block.rows[0]?.length ?? 1)));
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: block.rows.map((cells, rowIndex) => new TableRow({
      tableHeader: rowIndex === 0 && block.rows.length > 1,
      children: cells.map((cell, columnIndex) => new TableCell({
        width: { size: cellWidth, type: WidthType.PERCENTAGE },
        margins: { top: 40, bottom: 40, left: 100, right: 100 },
        borders: {
          top: { style: BorderStyle.SINGLE, size: 2, color: 'BFBFBF' },
          bottom: { style: BorderStyle.SINGLE, size: 2, color: 'BFBFBF' },
          left: { style: BorderStyle.SINGLE, size: 2, color: 'BFBFBF' },
          right: { style: BorderStyle.SINGLE, size: 2, color: 'BFBFBF' },
        },
        children: [new Paragraph({
          alignment: block.numericRightColumn && columnIndex === cells.length - 1
            ? AlignmentType.RIGHT
            : AlignmentType.LEFT,
          children: [new TextRun({ text: cell, bold: block.boldRowIndexes.includes(rowIndex) })],
        })],
      })),
    })),
  });
}

/** Ordered document items with their source y so visuals interleave correctly. */
export function layoutToDocxItems(layout: OcrPageLayout): DocxItem[] {
  const items: DocxItem[] = [];
  for (const block of layout.blocks) {
    if (block.kind === 'text') {
      if (block.heading) items.push({ y0: block.bbox.y0, node: headingParagraph(block.lines.join(' ')) });
      else for (const line of block.lines) items.push({ y0: block.bbox.y0, node: textParagraph(line) });
    } else if (block.kind === 'fields') {
      for (const row of block.rows) {
        for (const paragraph of labelValueParagraphs(row.label, row.value)) {
          items.push({ y0: block.bbox.y0, node: paragraph });
        }
      }
    } else {
      items.push({ y0: block.bbox.y0, node: buildOcrTable(block) });
    }
  }
  return items;
}

/** Build an editable DOCX from the user's proofread OCR pages. */
export async function ocrResultToDocx(result: Pick<OcrResult, 'pages'>): Promise<Blob> {
  if (!result.pages.length) throw new Error('There are no OCR pages to export.');
  const children: Array<Paragraph | Table> = [];
  for (const page of result.pages) {
    if (result.pages.length > 1) {
      children.push(new Paragraph({ text: `Page ${page.pageNumber}`, heading: HeadingLevel.HEADING_2 }));
    }
    const layout = analyzeOcrPageLayout(sourceLinesForPage(page), page.width ?? 612, page.height ?? 792);
    children.push(...layoutToDocxItems(layout).map((item) => item.node));
    children.push(new Paragraph({ children: [new TextRun({ text: ' ' })] }));
  }
  const document = new Document({
    creator: 'ApplyKit',
    title: 'Proofread OCR document',
    description: 'Created locally from browser OCR and user-proofread text.',
    styles: BASE_STYLES,
    sections: [{ properties: {}, children }],
  });
  return Packer.toBlob(document);
}

function isParagraph(node: Paragraph | Table): node is Paragraph {
  return node instanceof Paragraph;
}

/**
 * Build a reviewed Word reproduction with explicitly approved visual crops.
 * The structured text (headings, fields, tables) remains editable and the
 * selected images/stamps are inserted at their reviewed vertical position.
 */
export async function ocrResultToReviewedDocx(
  result: Pick<OcrResult, 'pages'>,
  pages: VisualPageAnalysis[],
  regions: VisualRegion[],
  options: { reviewed: boolean },
): Promise<Blob> {
  if (!options.reviewed) throw new Error('Review the OCR text and selected visual elements before creating the Word document.');
  if (!result.pages.length) throw new Error('There are no OCR pages to export.');
  const selected = regions.filter((region) => region.included && !region.duplicateOf);
  if (!selected.length) throw new Error('Select at least one reviewed image or stamp to include.');
  const { cropVisualRegion } = await import('@/lib/visual-migration');

  const children: Array<Paragraph | Table> = [];
  for (const page of result.pages) {
    if (result.pages.length > 1) {
      children.push(new Paragraph({ text: `Page ${page.pageNumber}`, heading: HeadingLevel.HEADING_2 }));
    }
    const layout = analyzeOcrPageLayout(sourceLinesForPage(page), page.width ?? 612, page.height ?? 792);
    const items = layoutToDocxItems(layout);
    const pageRegions = selected
      .filter((region) => region.pageNumber === page.pageNumber)
      .sort((a, b) => a.bbox.y0 - b.bbox.y0);
    let cursor = 0;
    for (const region of pageRegions) {
      while (cursor < items.length && items[cursor].y0 <= region.bbox.y0) {
        children.push(items[cursor].node);
        cursor += 1;
      }
      const analysis = pages.find((candidate) => candidate.pageNumber === region.pageNumber);
      if (!analysis) throw new Error(`Page ${region.pageNumber} visual analysis is not available. Detect the regions again before export.`);
      const blob = await cropVisualRegion(analysis, region);
      const cropBuffer = new Uint8Array(await blob.arrayBuffer());
      const boxWidth = Math.max(1, region.bbox.x1 - region.bbox.x0);
      const boxHeight = Math.max(1, region.bbox.y1 - region.bbox.y0);
      const width = Math.min(500, Math.max(80, Math.round(boxWidth)));
      const height = Math.min(600, Math.max(1, Math.round((width * boxHeight) / boxWidth)));
      children.push(new Paragraph({
        children: [new ImageRun({ data: cropBuffer, type: 'png', transformation: { width, height } })],
      }));
    }
    while (cursor < items.length) {
      children.push(items[cursor].node);
      cursor += 1;
    }
    children.push(new Paragraph({ children: [new TextRun({ text: ' ' })] }));
  }

  const document = new Document({
    creator: 'ApplyKit',
    title: 'Reviewed OCR document',
    description: 'Created locally from browser OCR, user-proofread text, and reviewed visual crops.',
    styles: BASE_STYLES,
    sections: [{ properties: {}, children }],
  });
  return Packer.toBlob(document);
}

/** Free text export mirrors the analyzed layout, with print artifacts excluded. */
export function ocrResultToText(result: Pick<OcrResult, 'pages'>): string {
  if (!result.pages.length) return '';
  const sections: string[] = [];
  for (const page of result.pages) {
    const layout = analyzeOcrPageLayout(sourceLinesForPage(page), page.width ?? 612, page.height ?? 792);
    const body = layoutToText(layout);
    sections.push(result.pages.length > 1 ? `Page ${page.pageNumber}\n${body}` : body);
  }
  return sections.join('\n\n');
}

/** Remove only control characters that make document editors unreliable. */
export function proofreadOcrText(value: string): string {
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/[ \t]+$/gm, '')
    .trim();
}

export function docxMimeType(): string {
  return DOCX_MIME;
}
