import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import {
  analyzeOcrPageLayout,
  layoutToText,
  repairSplitWordsInLine,
  type OcrLine,
  type OcrWord,
} from '@/lib/ocr-layout';
import { ocrResultToDocx, ocrResultToReviewedDocx, ocrResultToText, originalHeadingTexts, previewOcrPageLayout } from '@/lib/ocr-export';
import type { OcrPage, OcrResult } from '@/lib/ocr';

/**
 * Synthetic fixture mimicking the founder's failing sample: a browser-printed
 * TLScontact "Application Summary" (1 page, 612x792 pt) whose previous DOCX
 * export collapsed into jumbled running text. Word boxes mirror the measured
 * geometry of the original page.
 */
const PAGE_WIDTH = 612;
const PAGE_HEIGHT = 792;

/** Segment = [text, xStart] or [text, xStart, xEnd] (recorded page extents). */
type SegmentSpec = [string, number] | [string, number, number];

function wordsFor(text: string, x: number, xEnd: number | undefined, y: number, height: number, confidence: number): OcrWord[] {
  const words = text.split(/\s+/).filter(Boolean);
  const end = xEnd ?? x + text.length * height * 0.5;
  const totalChars = words.reduce((sum, word) => sum + word.length, 0);
  const charWidth = words.length > 1 ? Math.max(1, (end - x - 2.5 * (words.length - 1)) / totalChars) : Math.max(1, end - x) / totalChars;
  const out: OcrWord[] = [];
  let cursor = x;
  for (const word of words) {
    const width = Math.max(2, word.length * charWidth);
    out.push({ text: word, confidence, bbox: { x0: cursor, y0: y, x1: cursor + width, y1: y + height } });
    cursor += width + 2.5;
  }
  return out;
}

function line(segments: SegmentSpec[], y0: number, height: number, confidence = 95): OcrLine {
  const words = segments.flatMap(([text, x, xEnd]) => wordsFor(text, x, xEnd, y0, height, confidence));
  return {
    text: segments.map(([text]) => text).join(' '),
    confidence,
    bbox: {
      x0: Math.min(...segments.map(([, x]) => x)),
      y0,
      x1: words.length ? words[words.length - 1].bbox.x1 : Math.min(...segments.map(([, x]) => x)) + 40,
      y1: y0 + height,
    },
    words,
    kind: 'text',
  };
}

function sampleLines(): OcrLine[] {
  return [
    line([['5/18/26, 2:37 PM', 24, 130], ['Application Summary | TLScontact Yaoundé', 274, 588]], 22, 11, 88),
    line([['Congratulations, your appointment is booked!', 28, 358]], 164, 15),
    line([['Group number:', 28, 102], ['15518092', 116, 158]], 223, 12),
    line([['Reference', 28, 86]], 272, 12),
    line([['MICHELLE AZEUFO AZANKIE - 20968785', 28, 310]], 287, 13),
    line([['Your appointment time is', 28, 135], ['June 18, 2026 at 10:00 AM', 163, 309]], 314, 12),
    line([['French Institute Center', 67, 169]], 382, 13),
    line([['Address', 67, 107]], 416, 12),
    line([['French Institute of Cameroon, 140 Avenue du Président Ahmadou Ahidjo, BP 513, Yaoundé', 28, 484]], 443, 12),
    line([['Services subscribed', 67, 181]], 511, 13),
    line([['Examination fee', 34, 110], ['1x', 118, 129], ['XAF', 521, 538], ['210000', 542, 588]], 545, 12),
    line([['Service fee', 34, 86], ['1x', 92, 103], ['XAF', 527, 544], ['16000', 548, 584]], 566, 12),
    line([['T', 35, 41], ['otal', 43.5, 67], ['XAF 226000', 519, 588]], 594, 12),
    line([['https://ifc-polelangue.tlscontact.com/fr-fr/15518092/workflow/application-summary', 24, 530], ['1/1', 577, 590]], 775, 11, 88),
  ];
}

const SAMPLE_TEXT = sampleLines().map((item) => item.text).join('\n');

function sampleResult(): OcrResult {
  const pages: OcrPage[] = [{ pageNumber: 1, text: SAMPLE_TEXT, confidence: 94, width: PAGE_WIDTH, height: PAGE_HEIGHT, lines: sampleLines() }];
  return { text: SAMPLE_TEXT, pages, confidence: 94 };
}

function allBodyText(layout: ReturnType<typeof analyzeOcrPageLayout>): string {
  return layout.blocks.map((block) => {
    if (block.kind === 'text') return block.lines.join(' ');
    if (block.kind === 'fields') return block.rows.map((row) => `${row.label} ${row.value}`).join(' ');
    return block.rows.map((row) => row.join(' ')).join(' ');
  }).join('\n');
}

describe('sample layout analysis (TLScontact application summary)', () => {
  it('keeps the booked heading as its own bold block', () => {
    const layout = analyzeOcrPageLayout(sampleLines(), PAGE_WIDTH, PAGE_HEIGHT);
    const headings = layout.blocks.filter((block) => block.kind === 'text' && block.heading);
    expect(headings).toHaveLength(1);
    const heading = headings[0];
    expect(heading.kind).toBe('text');
    expect(heading.kind === 'text' && heading.lines[0]).toBe('Congratulations, your appointment is booked!');
  });

  it('pairs reference, appointment and centre labels with their values', () => {
    const layout = analyzeOcrPageLayout(sampleLines(), PAGE_WIDTH, PAGE_HEIGHT);
    const fields = layout.blocks.filter((block) => block.kind === 'fields');
    const pairs = fields.flatMap((block) => block.rows);
    expect(pairs).toContainEqual({ label: 'Reference', value: 'MICHELLE AZEUFO AZANKIE - 20968785' });
    expect(pairs).toContainEqual({ label: 'Your appointment time is', value: 'June 18, 2026 at 10:00 AM' });
    expect(pairs).toContainEqual({ label: 'Address', value: 'French Institute of Cameroon, 140 Avenue du Président Ahmadou Ahidjo, BP 513, Yaoundé' });
    expect(pairs).toContainEqual({ label: 'Group number', value: '15518092' });
  });

  it('rebuilds the services table with a right-aligned numeric column and bold Total', () => {
    const layout = analyzeOcrPageLayout(sampleLines(), PAGE_WIDTH, PAGE_HEIGHT);
    const tables = layout.blocks.filter((block) => block.kind === 'table');
    expect(tables).toHaveLength(1);
    const table = tables[0];
    expect(table.rows).toEqual([
      ['Examination fee 1x', 'XAF 210000'],
      ['Service fee 1x', 'XAF 16000'],
      ['Total', 'XAF 226000'],
    ]);
    expect(table.numericRightColumn).toBe(true);
    expect(table.boldRowIndexes).toEqual([2]);
    expect(JSON.stringify(table.rows)).toContain('Total');
    expect(JSON.stringify(table.rows)).not.toContain('T otal');
  });

  it('excludes the browser-print header and footer from the body', () => {
    const layout = analyzeOcrPageLayout(sampleLines(), PAGE_WIDTH, PAGE_HEIGHT);
    const body = allBodyText(layout);
    expect(body).not.toContain('1/1');
    expect(body).not.toContain('tlscontact.com');
    expect(body).not.toContain('5/18/26');
    expect(body).not.toContain('Application Summary');
    expect(layout.excluded.some((text) => text.includes('1/1'))).toBe(true);
    expect(layout.excluded.some((text) => text.includes('tlscontact.com'))).toBe(true);
    expect(layout.excluded.some((text) => text.includes('2:37 PM'))).toBe(true);
  });

  it('preserves the original reading order of the body', () => {
    const layout = analyzeOcrPageLayout(sampleLines(), PAGE_WIDTH, PAGE_HEIGHT);
    const body = allBodyText(layout);
    const order = [
      body.indexOf('Congratulations'),
      body.indexOf('Group number'),
      body.indexOf('MICHELLE AZEUFO'),
      body.indexOf('June 18, 2026'),
      body.indexOf('French Institute Center'),
      body.indexOf('Address'),
      body.indexOf('BP 513'),
      body.indexOf('Services subscribed'),
      body.indexOf('210000'),
    ];
    expect(order.every((position) => position >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });
});

describe('split-word repair', () => {
  it('rejoins fragments OCR split inside a word using geometry and a dictionary', () => {
    const make = (segments: SegmentSpec[], y0 = 0) => line(segments, y0, 12);
    expect(repairSplitWordsInLine(make([['T otal', 35]])).text).toBe('Total');
    expect(repairSplitWordsInLine(make([['o nly', 35]])).text).toBe('only');
    expect(repairSplitWordsInLine(make([['XAF', 521], ['210000', 542]])).text).toBe('XAF 210000');
    expect(repairSplitWordsInLine(make([['MICHELLE', 28], ['AZEUFO', 80]])).text).toBe('MICHELLE AZEUFO');
    expect(repairSplitWordsInLine(make([['French Institute of Cameroon', 28]])).text).toBe('French Institute of Cameroon');
  });
});

describe('structured DOCX export of the sample', () => {
  it('emits a real Word table with right-aligned amounts and a bold Total row', async () => {
    const blob = await ocrResultToDocx(sampleResult());
    expect(blob.type).toBe('application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const xml = (await zip.file('word/document.xml')?.async('string')) ?? '';
    expect(xml).toContain('<w:tbl>');
    expect(xml).toContain('w:val="right"');
    expect(xml).toContain('<w:b/>');
    expect(xml).toContain('Heading1');
    expect(xml).toContain('Congratulations, your appointment is booked!');
    expect(xml).toContain('XAF 226000');
    expect(xml).not.toContain('1/1');
    expect(xml).not.toContain('tlscontact.com');
    expect(xml).not.toContain('5/18/26');
  });

  it('renders labels and values on separate paragraphs, never run together', async () => {
    const blob = await ocrResultToDocx(sampleResult());
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const xml = (await zip.file('word/document.xml')?.async('string')) ?? '';
    expect(xml).toContain('Reference:');
    expect(xml).toContain('MICHELLE AZEUFO AZANKIE - 20968785');
    expect(xml).not.toContain('Reference MICHELLE');
    expect(xml).toContain('Address:');
  });

  it('free text export mirrors the analyzed layout without artifacts', () => {
    const text = ocrResultToText(sampleResult());
    expect(text).toContain('Congratulations, your appointment is booked!');
    expect(text).toContain('Reference: MICHELLE AZEUFO AZANKIE - 20968785');
    expect(text).toContain('Examination fee 1x\tXAF 210000');
    expect(text).not.toContain('1/1');
    expect(text).not.toContain('tlscontact.com');
  });
});

describe('proofread and reviewed export guards', () => {
  it('keeps user-edited lines as the document body', async () => {
    const blob = await ocrResultToDocx({
      pages: [{ pageNumber: 1, text: 'Edited by the user\nSecond line', confidence: 100 }],
    });
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const xml = (await zip.file('word/document.xml')?.async('string')) ?? '';
    expect(xml).toContain('Edited by the user');
    expect(xml).toContain('Second line');
  });

  it('requires explicit review and at least one selected visual region', async () => {
    await expect(ocrResultToReviewedDocx(sampleResult(), [], [], { reviewed: false }))
      .rejects.toThrow('Review');
    await expect(ocrResultToReviewedDocx(sampleResult(), [], [], { reviewed: true }))
      .rejects.toThrow('Select at least one reviewed image or stamp');
  });
});

describe('proofread round-trip', () => {
  it('keeps heading detection and table columns when the user edits the text', async () => {
    const page = sampleResult().pages[0];
    const headings = originalHeadingTexts(page);
    expect(headings.has('congratulations, your appointment is booked!')).toBe(true);
    const editedText = ocrResultToText(sampleResult());
    const editedPage: OcrPage = { ...page, text: editedText, edited: true };
    const layout = previewOcrPageLayout(editedPage);
    const heading = layout.blocks.find((block) => block.kind === 'text' && block.heading);
    expect(heading?.kind === 'text' && heading.lines[0]).toBe('Congratulations, your appointment is booked!');
    const table = layout.blocks.find((block) => block.kind === 'table');
    expect(table?.kind === 'table' && table.rows).toContainEqual(['Examination fee 1x', 'XAF 210000']);
    expect(table?.kind === 'table' && table.rows).toContainEqual(['Total', 'XAF 226000']);

    const blob = await ocrResultToDocx({ pages: [editedPage] });
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const xml = (await zip.file('word/document.xml')?.async('string')) ?? '';
    expect(xml).toContain('Heading1');
    expect(xml).toContain('<w:tbl>');
    expect(xml).toContain('<w:b/>');
    expect(xml).toContain('XAF 226000');
  });

  it('lets edited text override the recognized geometry in the DOCX', async () => {
    const original = sampleResult().pages[0];
    const blob = await ocrResultToDocx({
      pages: [{ ...original, text: 'Edited line one\nEdited line two', edited: true }],
    });
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const xml = (await zip.file('word/document.xml')?.async('string')) ?? '';
    expect(xml).toContain('Edited line one');
    expect(xml).toContain('Edited line two');
    expect(xml).not.toContain('MICHELLE');
  });

  it('marks low-confidence words for the proofreader', () => {
    const lines = sampleLines();
    lines[1] = { ...lines[1], words: lines[1].words.map((word) => ({ ...word, confidence: 58 })) };
    const layout = analyzeOcrPageLayout(lines, PAGE_WIDTH, PAGE_HEIGHT);
    const heading = layout.blocks.find((block) => block.kind === 'text' && block.heading);
    expect(heading?.kind === 'text' && heading.words?.every((word) => word.confidence === 58)).toBe(true);
    const weak = (heading?.kind === 'text' ? heading.words ?? [] : []).map((word) => word.text);
    expect(weak).toContain('Congratulations,');
  });
});

describe('layoutToText field rendering', () => {
  it('renders a multi-page analyzed layout with fields and tables as text', () => {
    const layout = analyzeOcrPageLayout(sampleLines(), PAGE_WIDTH, PAGE_HEIGHT);
    const text = layoutToText(layout);
    expect(text.split('\n')[0]).toBe('Congratulations, your appointment is booked!');
    expect(text).toContain('Reference: MICHELLE AZEUFO AZANKIE - 20968785');
    expect(text).toContain('Total\tXAF 226000');
  });
});
