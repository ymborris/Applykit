export type BoundingBox = { x0: number; y0: number; x1: number; y1: number };

export type OcrWord = {
  text: string;
  confidence: number;
  bbox: BoundingBox;
  pageNumber?: number;
};

export type OcrLineKind = 'text' | 'heading' | 'list' | 'watermark';

export type OcrLine = {
  text: string;
  confidence: number;
  bbox: BoundingBox;
  words: OcrWord[];
  kind: OcrLineKind;
  pageNumber?: number;
};

export type OcrParagraph = {
  text: string;
  confidence: number;
  bbox: BoundingBox;
  lines: OcrLine[];
  pageNumber?: number;
};

export type OcrBlock = {
  text: string;
  confidence: number;
  bbox: BoundingBox;
  paragraphs: OcrParagraph[];
  pageNumber?: number;
};

export type PageDimensions = { width?: number; height?: number };

export function normalizeBox(box: unknown): BoundingBox | null {
  if (Array.isArray(box) && box.length >= 4) {
    return normalizeBox({ x0: box[0], y0: box[1], x1: box[2], y1: box[3] });
  }
  if (!box || typeof box !== 'object') return null;
  const value = box as Record<string, unknown>;
  const numbers = [value.x0, value.y0, value.x1, value.y1].map(Number);
  if (!numbers.every(Number.isFinite)) return null;
  const [x0, y0, x1, y1] = numbers;
  if (x1 < x0 || y1 < y0) return null;
  return { x0, y0, x1, y1 };
}

export function boxHeight(box: BoundingBox): number {
  return Math.max(0, box.y1 - box.y0);
}

export function boxWidth(box: BoundingBox): number {
  return Math.max(0, box.x1 - box.x0);
}

export function boxArea(box: BoundingBox): number {
  return boxWidth(box) * boxHeight(box);
}

export function unionBox(boxes: BoundingBox[]): BoundingBox | null {
  if (!boxes.length) return null;
  return {
    x0: Math.min(...boxes.map((box) => box.x0)),
    y0: Math.min(...boxes.map((box) => box.y0)),
    x1: Math.max(...boxes.map((box) => box.x1)),
    y1: Math.max(...boxes.map((box) => box.y1)),
  };
}

export function intersectBox(box: BoundingBox, bounds: BoundingBox): BoundingBox | null {
  const intersection = {
    x0: Math.max(0, box.x0, bounds.x0),
    y0: Math.max(0, box.y0, bounds.y0),
    x1: Math.min(box.x1, bounds.x1),
    y1: Math.min(box.y1, bounds.y1),
  };
  return boxWidth(intersection) > 0 && boxHeight(intersection) > 0 ? intersection : null;
}

export function scaleBox(
  box: BoundingBox,
  source: { width: number; height: number },
  target: { width: number; height: number },
): BoundingBox {
  const scaleX = target.width / Math.max(1, source.width);
  const scaleY = target.height / Math.max(1, source.height);
  return { x0: box.x0 * scaleX, y0: box.y0 * scaleY, x1: box.x1 * scaleX, y1: box.y1 * scaleY };
}

function numberInRange(value: unknown, fallback = 0): number {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(0, Math.min(100, number)) : fallback;
}

function average(values: number[]): number {
  return values.length ? values.reduce((total, value) => total + value, 0) / values.length : 0;
}

export function lineKind(text: string, box: BoundingBox, pageHeight = 0): OcrLineKind {
  const trimmed = text.trim();
  if (/^(?:[-*•▪◦]|\d+[.)])\s+/.test(trimmed)) return 'list';
  const height = boxHeight(box);
  const shortHeading = trimmed.length > 0 && trimmed.length <= 70 && !/[.!?]$/.test(trimmed);
  const largeHeading = pageHeight > 0 && height > pageHeight * 0.035;
  if ((shortHeading && height >= 18) || largeHeading) return 'heading';
  return 'text';
}

/**
 * Convert Tesseract's nested output without inventing text for empty regions.
 * Dimensions are optional for tests and older callers; when supplied they keep
 * visual classification anchored to the actual rendered page rather than to the
 * largest recognized block.
 */
export function normalizeOcrBlocks(
  rawBlocks: unknown,
  pageNumber = 1,
  dimensions: PageDimensions = {},
): {
  blocks: OcrBlock[];
  lines: OcrLine[];
  words: OcrWord[];
  pageWidth: number;
  pageHeight: number;
} {
  const blocks: OcrBlock[] = [];
  const lines: OcrLine[] = [];
  const words: OcrWord[] = [];
  let detectedWidth = 0;
  let detectedHeight = 0;
  if (!Array.isArray(rawBlocks)) {
    return {
      blocks,
      lines,
      words,
      pageWidth: dimensions.width && dimensions.width > 0 ? dimensions.width : 0,
      pageHeight: dimensions.height && dimensions.height > 0 ? dimensions.height : 0,
    };
  }

  for (const rawBlock of rawBlocks) {
    if (!rawBlock || typeof rawBlock !== 'object') continue;
    const blockRecord = rawBlock as Record<string, unknown>;
    const blockBox = normalizeBox(blockRecord.bbox);
    if (!blockBox) continue;
    detectedWidth = Math.max(detectedWidth, blockBox.x1);
    detectedHeight = Math.max(detectedHeight, blockBox.y1);
    const paragraphs: OcrParagraph[] = [];
    const rawParagraphs = Array.isArray(blockRecord.paragraphs) ? blockRecord.paragraphs : [];
    for (const rawParagraph of rawParagraphs) {
      if (!rawParagraph || typeof rawParagraph !== 'object') continue;
      const paragraphRecord = rawParagraph as Record<string, unknown>;
      const paragraphBox = normalizeBox(paragraphRecord.bbox) ?? blockBox;
      const paragraphLines: OcrLine[] = [];
      const rawLines = Array.isArray(paragraphRecord.lines) ? paragraphRecord.lines : [];
      for (const rawLine of rawLines) {
        if (!rawLine || typeof rawLine !== 'object') continue;
        const lineRecord = rawLine as Record<string, unknown>;
        const lineBox = normalizeBox(lineRecord.bbox);
        if (!lineBox) continue;
        detectedWidth = Math.max(detectedWidth, lineBox.x1);
        detectedHeight = Math.max(detectedHeight, lineBox.y1);
        const lineWords: OcrWord[] = [];
        const rawWords = Array.isArray(lineRecord.words) ? lineRecord.words : [];
        for (const rawWord of rawWords) {
          if (!rawWord || typeof rawWord !== 'object') continue;
          const wordRecord = rawWord as Record<string, unknown>;
          const wordBox = normalizeBox(wordRecord.bbox);
          const text = typeof wordRecord.text === 'string' ? wordRecord.text.trim() : '';
          if (!wordBox || !text) continue;
          detectedWidth = Math.max(detectedWidth, wordBox.x1);
          detectedHeight = Math.max(detectedHeight, wordBox.y1);
          lineWords.push({
            text,
            confidence: numberInRange(wordRecord.confidence),
            bbox: wordBox,
            pageNumber,
          });
        }
        const text = typeof lineRecord.text === 'string' && lineRecord.text.trim()
          ? lineRecord.text.trim()
          : lineWords.map((word) => word.text).join(' ').trim();
        if (!text) continue;
        const line: OcrLine = {
          text,
          confidence: lineRecord.confidence === undefined
            ? average(lineWords.map((word) => word.confidence))
            : numberInRange(lineRecord.confidence),
          bbox: lineBox,
          words: lineWords,
          kind: 'text',
          pageNumber,
        };
        paragraphLines.push(line);
        lines.push(line);
        words.push(...lineWords);
      }
      const text = typeof paragraphRecord.text === 'string' && paragraphRecord.text.trim()
        ? paragraphRecord.text.trim()
        : paragraphLines.map((line) => line.text).join('\n').trim();
      if (!text && !paragraphLines.length) continue;
      paragraphs.push({
        text,
        confidence: paragraphRecord.confidence === undefined
          ? average(paragraphLines.map((line) => line.confidence))
          : numberInRange(paragraphRecord.confidence),
        bbox: paragraphBox,
        lines: paragraphLines,
        pageNumber,
      });
    }
    blocks.push({
      text: typeof blockRecord.text === 'string' && blockRecord.text.trim()
        ? blockRecord.text.trim()
        : paragraphs.map((paragraph) => paragraph.text).join('\n').trim(),
      confidence: blockRecord.confidence === undefined
        ? average(paragraphs.map((paragraph) => paragraph.confidence))
        : numberInRange(blockRecord.confidence),
      bbox: blockBox,
      paragraphs,
      pageNumber,
    });
  }

  const pageWidth = dimensions.width && dimensions.width > 0 ? dimensions.width : detectedWidth;
  const pageHeight = dimensions.height && dimensions.height > 0 ? dimensions.height : detectedHeight;
  for (const line of lines) line.kind = lineKind(line.text, line.bbox, pageHeight);
  lines.sort((a, b) => a.bbox.y0 - b.bbox.y0 || a.bbox.x0 - b.bbox.x0);
  blocks.sort((a, b) => a.bbox.y0 - b.bbox.y0 || a.bbox.x0 - b.bbox.x0);
  return { blocks, lines, words, pageWidth, pageHeight };
}

function byReadingPosition(a: OcrLine, b: OcrLine): number {
  return a.bbox.y0 - b.bbox.y0 || a.bbox.x0 - b.bbox.x0;
}

function verticalOverlap(a: BoundingBox, b: BoundingBox): number {
  return Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
}

/**
 * Turn scattered OCR lines into a readable, editable text layout. Lines on the
 * same visual row are joined; clearly separated columns are read independently.
 * This is deterministic geometry, not an AI rewrite of the recognized text.
 */
export function layoutOcrText(lines: OcrLine[], pageWidth = 0, pageHeight = 0): string {
  const usable = lines.filter((line) => line.text.trim()).sort(byReadingPosition);
  if (!usable.length) return '';
  if (usable.length === 1) return usable[0].text.trim();

  const width = pageWidth || Math.max(...usable.map((line) => line.bbox.x1));
  const height = pageHeight || Math.max(...usable.map((line) => line.bbox.y1));
  const left = usable.filter((line) => (line.bbox.x0 + line.bbox.x1) / 2 < width / 2 && boxWidth(line.bbox) < width * 0.7);
  const right = usable.filter((line) => (line.bbox.x0 + line.bbox.x1) / 2 >= width / 2 && boxWidth(line.bbox) < width * 0.7);
  const leftEdge = left.length ? Math.max(...left.map((line) => line.bbox.x1)) : 0;
  const rightEdge = right.length ? Math.min(...right.map((line) => line.bbox.x0)) : width;
  const columns = left.length >= 2 && right.length >= 2 && rightEdge > leftEdge + width * 0.04;
  const ordered = columns
    ? [...left.sort(byReadingPosition), ...right.sort(byReadingPosition)]
    : usable;

  const rows: OcrLine[][] = [];
  for (const line of ordered) {
    const row = rows[rows.length - 1];
    const overlaps = row?.some((candidate) => verticalOverlap(candidate.bbox, line.bbox) > Math.min(boxHeight(candidate.bbox), boxHeight(line.bbox)) * 0.45) ?? false;
    if (row?.length && overlaps && !columns) row.push(line);
    else rows.push([line]);
  }
  const medianHeight = [...usable.map((line) => boxHeight(line.bbox))].sort((a, b) => a - b)[Math.floor(usable.length / 2)] || 12;
  const output: string[] = [];
  let previousBottom = 0;
  for (const row of rows) {
    const top = Math.min(...row.map((line) => line.bbox.y0));
    const bottom = Math.max(...row.map((line) => line.bbox.y1));
    if (previousBottom && top - previousBottom > Math.max(medianHeight * 1.35, height * 0.025)) output.push('');
    output.push(row.sort((a, b) => a.bbox.x0 - b.bbox.x0).map((line) => line.text.trim()).join(' ').replace(/\s+/g, ' '));
    previousBottom = bottom;
  }
  return output.join('\n').trim();
}

export type VisualRegion = {
  id: string;
  pageNumber: number;
  bbox: BoundingBox;
  kind: 'logo' | 'header' | 'stamp' | 'signature' | 'photo' | 'table' | 'other';
  included: boolean;
  duplicateOf?: string;
};

export type ConnectedRegion = { bbox: BoundingBox; area: number };

/** Downscaled, dependency-free 8-connected component detection for canvas pixels. */
export function connectedComponents(
  width: number,
  height: number,
  foreground: Uint8Array,
  options: { minArea?: number; maxComponents?: number } = {},
): ConnectedRegion[] {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || foreground.length !== width * height) {
    throw new Error('Foreground data must match the supplied image dimensions.');
  }
  const minArea = options.minArea ?? 12;
  const maxComponents = options.maxComponents ?? 500;
  const visited = new Uint8Array(foreground.length);
  const regions: ConnectedRegion[] = [];
  const stack: number[] = [];
  for (let start = 0; start < foreground.length; start += 1) {
    if (!foreground[start] || visited[start]) continue;
    visited[start] = 1;
    stack.push(start);
    let area = 0;
    let x0 = start % width;
    let x1 = x0;
    let y0 = Math.floor(start / width);
    let y1 = y0;
    while (stack.length) {
      const index = stack.pop()!;
      const x = index % width;
      const y = Math.floor(index / width);
      area += 1;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x);
      y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          if (!dx && !dy) continue;
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const next = ny * width + nx;
          if (foreground[next] && !visited[next]) {
            visited[next] = 1;
            stack.push(next);
          }
        }
      }
    }
    if (area >= minArea && regions.length < maxComponents) regions.push({ bbox: { x0, y0, x1: x1 + 1, y1: y1 + 1 }, area });
  }
  return regions.sort((a, b) => a.bbox.y0 - b.bbox.y0 || a.bbox.x0 - b.bbox.x0);
}

export function mergeNearbyRegions(
  regions: ConnectedRegion[],
  options: { horizontalGap?: number; verticalGap?: number; maxAreaRatio?: number } = {},
): ConnectedRegion[] {
  const horizontalGap = options.horizontalGap ?? 8;
  const verticalGap = options.verticalGap ?? 5;
  const merged = regions.map((region) => ({ ...region }));
  let changed = true;
  while (changed) {
    changed = false;
    outer: for (let i = 0; i < merged.length; i += 1) {
      for (let j = i + 1; j < merged.length; j += 1) {
        const a = merged[i].bbox;
        const b = merged[j].bbox;
        const horizontal = a.y1 < b.y0 ? b.y0 - a.y1 : b.y1 < a.y0 ? a.y1 - b.y1 : 0;
        const vertical = a.x1 < b.x0 ? b.x0 - a.x1 : b.x1 < a.x0 ? a.x0 - b.x1 : 0;
        const overlapsX = a.x1 >= b.x0 && b.x1 >= a.x0;
        const overlapsY = a.y1 >= b.y0 && b.y1 >= a.y0;
        const close = (overlapsX && horizontal <= verticalGap) || (overlapsY && vertical <= horizontalGap)
          || (horizontal <= verticalGap && vertical <= horizontalGap);
        if (!close) continue;
        const box = unionBox([a, b])!;
        merged[i] = { bbox: box, area: merged[i].area + merged[j].area };
        merged.splice(j, 1);
        changed = true;
        break outer;
      }
    }
  }
  return merged;
}

export function classifyVisualRegion(region: ConnectedRegion, pageWidth: number, pageHeight: number): VisualRegion['kind'] {
  const width = boxWidth(region.bbox);
  const height = boxHeight(region.bbox);
  const areaRatio = boxArea(region.bbox) / Math.max(1, pageWidth * pageHeight);
  const aspect = width / Math.max(1, height);
  if (areaRatio > 0.2 || (width > pageWidth * 0.45 && height > pageHeight * 0.2)) return 'photo';
  if (width > pageWidth * 0.65 && height < pageHeight * 0.12) return 'header';
  if (width > pageWidth * 0.35 && height > pageHeight * 0.08) return 'table';
  if (height < pageHeight * 0.045 && aspect > 3) return 'signature';
  if (height < pageHeight * 0.08 && width < pageWidth * 0.25) return 'stamp';
  if (width < pageWidth * 0.25 && height < pageHeight * 0.15) return 'logo';
  return 'other';
}

export function regionsFromForeground(
  width: number,
  height: number,
  foreground: Uint8Array,
  pageNumber = 1,
  options: { minArea?: number; maxComponents?: number; horizontalGap?: number; verticalGap?: number } = {},
): VisualRegion[] {
  const components = connectedComponents(width, height, foreground, options);
  const merged = mergeNearbyRegions(components, options);
  return merged.map((region, index) => ({
    id: `page-${pageNumber}-region-${index + 1}`,
    pageNumber,
    bbox: region.bbox,
    kind: classifyVisualRegion(region, width, height),
    included: true,
  }));
}

function intersectionOverUnion(a: BoundingBox, b: BoundingBox): number {
  const intersection = intersectBox(a, b);
  if (!intersection) return 0;
  const union = boxArea(a) + boxArea(b) - boxArea(intersection);
  return union > 0 ? boxArea(intersection) / union : 0;
}

export function deduplicateVisualRegions(regions: VisualRegion[]): VisualRegion[] {
  const sorted = [...regions].sort((a, b) => boxArea(b.bbox) - boxArea(a.bbox));
  const kept: VisualRegion[] = [];
  for (const region of sorted) {
    const duplicate = kept.find((candidate) => candidate.pageNumber === region.pageNumber
      && (intersectionOverUnion(candidate.bbox, region.bbox) >= 0.72
        || (candidate.kind === region.kind && boxArea(candidate.bbox) > 0
          && intersectionOverUnion(candidate.bbox, region.bbox) >= 0.4)));
    if (duplicate) kept.push({ ...region, included: false, duplicateOf: duplicate.id });
    else kept.push(region);
  }
  return kept.sort((a, b) => a.pageNumber - b.pageNumber || a.bbox.y0 - b.bbox.y0 || a.bbox.x0 - b.bbox.x0);
}

export function isLikelyWatermarkLine(line: OcrLine, pageHeight: number, repeatedText: boolean): boolean {
  const height = boxHeight(line.bbox);
  return (repeatedText && line.confidence < 82) || (line.confidence < 48 && height > pageHeight * 0.025);
}


/* ------------------------------------------------------------------ *
 * Phase 5 layout analysis: rows, columns, tables, label/value pairs,  *
 * heading hierarchy, and browser-print artifact exclusion. All        *
 * deterministic geometry over the recognized word boxes — no AI, no   *
 * invented text; repairs only re-join fragments OCR visibly split.    *
 * ------------------------------------------------------------------ */

export type OcrLayoutTextBlock = {
  kind: 'text';
  bbox: BoundingBox;
  lines: string[];
  heading: boolean;
  /** Source words of this block, for confidence highlighting in the proofreader. */
  words?: OcrWord[];
  pageNumber?: number;
};

export type OcrLayoutFieldsBlock = {
  kind: 'fields';
  bbox: BoundingBox;
  rows: Array<{ label: string; value: string }>;
  pageNumber?: number;
};

export type OcrLayoutTableBlock = {
  kind: 'table';
  bbox: BoundingBox;
  rows: string[][];
  numericRightColumn: boolean;
  boldRowIndexes: number[];
  pageNumber?: number;
};

export type OcrLayoutBlock = OcrLayoutTextBlock | OcrLayoutFieldsBlock | OcrLayoutTableBlock;

export type OcrPageLayout = {
  blocks: OcrLayoutBlock[];
  /** Print header/footer strings excluded from the body (shown to the proofreader). */
  excluded: string[];
  pageWidth: number;
  pageHeight: number;
};

/** Common document words used only to re-join fragments OCR split apart. */
const SPLIT_WORD_DICTIONARY = new Set([
  'total', 'subtotal', 'amount', 'about', 'above', 'address', 'after', 'again', 'all', 'also', 'always', 'and',
  'another', 'any', 'appointment', 'are', 'around', 'at', 'attention', 'before', 'being', 'below', 'between',
  'both', 'but', 'by', 'can', 'centre', 'center', 'contact', 'copy', 'could', 'date', 'details', 'document',
  'down', 'due', 'each', 'email', 'every', 'fee', 'fees', 'file', 'first', 'for', 'form', 'found', 'from',
  'further', 'grand', 'group', 'have', 'here', 'holder', 'how', 'invoice', 'issued', 'it', 'its', 'just',
  'letter', 'list', 'name', 'no', 'not', 'now', 'number', 'of', 'on', 'only', 'or', 'order', 'other', 'our',
  'out', 'over', 'own', 'page', 'paid', 'part', 'passport', 'payment', 'per', 'person', 'phone', 'place',
  'please', 'reference', 'refund', 'service', 'should', 'signed', 'some', 'status', 'street', 'subscribed',
  'sum', 'than', 'that', 'the', 'their', 'them', 'then', 'there', 'these', 'they', 'this', 'time', 'to',
  'total fees', 'two', 'type', 'under', 'until', 'up', 'upon', 'use', 'used', 'very', 'via', 'was', 'way',
  'we', 'web', 'website', 'were', 'what', 'when', 'where', 'which', 'while', 'who', 'why', 'will', 'with',
  'within', 'without', 'would', 'you', 'your',
]);

const PRINT_ARTIFACT_PATTERNS: RegExp[] = [
  /https?:\/\/\S+/i,
  /\b\d{1,2}\/\d{1,2}\/\d{2,4},?\s+\d{1,2}:\d{2}\s*(?:am|pm)?\b/i,
  /^\d{1,3}\s*\/\s*\d{1,3}$/,
  /\bpage\s+\d+\s+of\s+\d+\b/i,
];

function median(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function wordGaps(line: OcrLine): number[] {
  const gaps: number[] = [];
  for (let index = 1; index < line.words.length; index += 1) {
    const gap = line.words[index].bbox.x0 - line.words[index - 1].bbox.x1;
    if (gap >= 0) gaps.push(gap);
  }
  return gaps;
}

function isDictionaryWord(value: string): boolean {
  return SPLIT_WORD_DICTIONARY.has(value.toLowerCase());
}

/**
 * Repair fragments OCR split inside one line ("T otal" → "Total").
 * Joins only when the geometry (gap far smaller than a typed word space,
 * relative to the page's typical space) or a dictionary match shows the
 * fragments are one word; never joins across a number or an uppercase
 * continuation, so "XAF 210000" and proper nouns stay separate.
 */
export function repairSplitWordsInLine(
  line: OcrLine,
  context: { typicalSpace?: number } = {},
): OcrLine {
  if (line.words.length < 2) return line;
  const gaps = wordGaps(line);
  const positiveGaps = gaps.filter((gap) => gap > 0);
  const localGap = median(positiveGaps.length ? positiveGaps : [0]);
  const typicalSpace = context.typicalSpace ?? localGap;
  const tinyGapLimit = Math.max(1.5, typicalSpace * 0.6);
  const smallGapLimit = Math.max(2, typicalSpace * 1.1);
  const words: OcrWord[] = [];
  for (const word of line.words) {
    const previous = words[words.length - 1];
    if (previous && canJoinWords(previous, word, tinyGapLimit, smallGapLimit)) {
      words[words.length - 1] = {
        ...previous,
        text: previous.text + word.text,
        confidence: Math.min(previous.confidence, word.confidence),
        bbox: unionBox([previous.bbox, word.bbox])!,
      };
    } else {
      words.push(word);
    }
  }
  const text = words.map((word) => word.text).join(' ').replace(/\s+/g, ' ').trim();
  return { ...line, words, text: text || line.text };
}

function canJoinWords(first: OcrWord, second: OcrWord, tinyGapLimit: number, smallGapLimit: number): boolean {
  const left = first.text;
  const right = second.text;
  if (!left || !right) return false;
  if (/\d/.test(right) || /\d/.test(left)) return false;
  const firstRight = right[0];
  // Never glue an uppercase continuation ("A Zeufo") or a number onto a word.
  if (firstRight === firstRight.toUpperCase() && firstRight !== firstRight.toLowerCase()) return false;
  const gap = second.bbox.x0 - first.bbox.x1;
  const tinyGap = gap >= 0 && gap <= tinyGapLimit;
  const smallGap = gap >= 0 && gap <= smallGapLimit;
  const combined = `${left}${right}`.toLowerCase();
  // "T otal" → "Total": a lone letter re-joins when the result is a common
  // word and the gap shows OCR split it, not the author.
  if (left.length === 1 && /[a-z]/i.test(left) && /^[a-z]/.test(right) && smallGap && isDictionaryWord(combined)) return true;
  if (left.length === 1 && /[a-z]/.test(left) && /^[a-z]/.test(right) && tinyGap) return true;
  if (/^[A-Za-z]{2,}$/.test(left) && /^[a-z]{2,}$/.test(right) && tinyGap && isDictionaryWord(combined)) return true;
  return false;
}

function looksLikePrintArtifact(line: OcrLine, pageWidth: number, pageHeight: number, medianHeight: number): boolean {
  const height = boxHeight(line.bbox);
  const topZone = line.bbox.y1 <= pageHeight * 0.065;
  const bottomZone = line.bbox.y0 >= pageHeight * 0.935;
  if (!topZone && !bottomZone) return false;
  const matchesPattern = PRINT_ARTIFACT_PATTERNS.some((pattern) => pattern.test(line.text.trim()))
    || / \| /.test(line.text);
  const tiny = medianHeight > 0 && height < medianHeight * 0.92;
  return matchesPattern || (tiny && line.text.trim().length > 0);
}

type LayoutBand = {
  lines: OcrLine[];
  bbox: BoundingBox;
  cells: string[];
  cellXs: number[];
  segments: OcrSegment[];
};

type OcrSegment = { text: string; x0: number; x1: number };

/**
 * Splits a visual row into cells by sweeping the row's word boxes for white
 * gutters: a cut is accepted only when the gutter is clearly wider than the
 * typed word spaces of the row (ratio test) and at least the page minimum.
 * A "Label: value" inside one cell is split at the colon so labels and values
 * never run together.
 */
function bandSegments(band: LayoutBand, minCutWidth: number, typicalSpace: number): OcrSegment[] {
  const lines = [...band.lines].sort((a, b) => a.bbox.x0 - b.bbox.x0);
  const words = lines
    .flatMap((line) => line.words)
    .filter((word) => word.text)
    .sort((a, b) => a.bbox.x0 - b.bbox.x0);

  // A cut must be clearly wider than the page's typed word spaces.
  const cutThreshold = Math.max(minCutWidth, typicalSpace * 1.5);

  let cuts: number[] = [];
  if (words.length) {
    const gutters: Array<[number, number]> = [];
    let maxX1 = -Infinity;
    for (const word of words) {
      if (maxX1 > -Infinity && word.bbox.x0 > maxX1) gutters.push([maxX1, word.bbox.x0]);
      maxX1 = Math.max(maxX1, word.bbox.x1);
    }
    cuts = gutters
      .filter(([start, end]) => end - start >= cutThreshold)
      .map(([start, end]) => (start + end) / 2)
      .sort((a, b) => a - b);
  } else {
    // Line-box fallback for rows of bare lines (no per-word boxes).
    cuts = [];
    for (let index = 1; index < lines.length; index += 1) {
      const start = lines[index - 1].bbox.x1;
      const end = lines[index].bbox.x0;
      if (end - start >= cutThreshold) cuts.push((start + end) / 2);
    }
  }

  const segments: OcrSegment[] = [];
  for (const line of lines) {
    const parts: OcrWord[][] = [[]];
    for (const word of [...line.words].sort((a, b) => a.bbox.x0 - b.bbox.x0)) {
      let cellIndex = 0;
      while (cellIndex < cuts.length && word.bbox.x0 >= cuts[cellIndex]) cellIndex += 1;
      while (parts.length <= cellIndex) parts.push([]);
      parts[cellIndex].push(word);
    }
    if (!parts.some((part) => part.length)) {
      // No usable word geometry: fall back to the whole line text.
      if (segments.length) {
        const previous = segments[segments.length - 1];
        previous.text = `${previous.text} ${line.text}`.replace(/\s+/g, ' ');
        previous.x1 = Math.max(previous.x1, line.bbox.x1);
      } else {
        segments.push({ text: line.text.trim(), x0: line.bbox.x0, x1: line.bbox.x1 });
      }
      continue;
    }
    for (let index = 0; index < parts.length; index += 1) {
      const cellWords = parts[index];
      if (!cellWords.length) continue;
      const text = cellWords.map((word) => word.text).join(' ').replace(/\s+/g, ' ').trim();
      segments.push({
        text,
        x0: Math.min(...cellWords.map((word) => word.bbox.x0)),
        x1: Math.max(...cellWords.map((word) => word.bbox.x1)),
      });
    }
  }

  return segments.flatMap((segment) => splitLabelValueSegment(segment));
}

/**
 * Splits a lone "Label: value" cell at the colon (never inside a time such as
 * "10:00" or a ratio), so labels and values never run together.
 */
function splitLabelValueSegment(segment: OcrSegment): OcrSegment[] {
  const match = segment.text.match(/^((?:[A-Za-z][A-Za-z0-9'’&./ -]{0,30}?)[A-Za-z']:\s*)(\S.*)$/);
  if (!match || /\d\s*:/.test(match[1])) return [segment];
  const splitX = segment.x0 + (segment.x1 - segment.x0) * (match[1].length / segment.text.length);
  return [
    { text: match[1].replace(/:\s*$/, ':').trim(), x0: segment.x0, x1: splitX },
    { text: match[2].trim(), x0: splitX, x1: segment.x1 },
  ];
}

function isLabelCandidate(text: string): boolean {
  const trimmed = text.trim().replace(/:\s*$/, '');
  if (!trimmed || /\d/.test(trimmed)) return false;
  const words = trimmed.split(/\s+/);
  if (words.length > 5 || trimmed.length > 48) return false;
  if (/[.!?]$/.test(trimmed)) return false;
  return /^[\p{L}][\p{L}'’ -]*$/u.test(trimmed);
}

function alignWithin(a: number, b: number, tolerance: number): boolean {
  return Math.abs(a - b) <= tolerance;
}

function numericCell(text: string): boolean {
  return /\d{2,}/.test(text.replace(/[^\d]/g, ' ')) || /\d/.test(text) && text.replace(/[^\dA-Za-z]/g, '').length >= 3;
}

function totalRow(cells: string[]): boolean {
  return /^(?:grand\s+total|sub\s*-?total|total|sum|balance|amount\s+due)\b/i.test(cells[0]?.trim() ?? '');
}

/**
 * Assembles ragged table rows into a consistent column grid. An anchor column
 * start (the one most rows can match) splits each row into a leading part and
 * a trailing part; surplus cells on either side are merged into the adjacent
 * column, so "Examination fee | 1x | XAF | 210000" and "Total | XAF 226000"
 * become the same two-column table. Returns null when the rows do not share a
 * common column anchor (e.g. a sequence of label/value lines), so ordinary
 * field bands are never misread as a table.
 */
function normalizeTableRows(rows: OcrSegment[][], tolerance: number): OcrSegment[][] | null {
  if (rows.length < 2) return [...rows];
  const minCount = Math.min(...rows.map((row) => row.length));
  if (minCount < 1) return [...rows];

  const matchedTrailing = (row: OcrSegment[], anchor: number): number => {
    for (let i = row.length - 1; i >= 0; i -= 1) {
      if (Math.abs(row[i].x0 - anchor) <= tolerance) return i;
    }
    return -1;
  };

  let bestAnchor = rows[0][rows[0].length - 1].x0;
  let bestScore = -1;
  let bestMinTrailing = Number.POSITIVE_INFINITY;
  for (const row of rows) {
    const anchor = row[row.length - 1].x0;
    const trailingLengths: number[] = [];
    let score = 0;
    for (const other of rows) {
      const matched = matchedTrailing(other, anchor);
      if (matched >= 0) {
        score += 1;
        trailingLengths.push(other.length - matched);
      }
    }
    if (!trailingLengths.length) continue;
    const minTrailing = Math.min(...trailingLengths);
    if (score > bestScore || (score === bestScore && minTrailing < bestMinTrailing)) {
      bestScore = score;
      bestAnchor = anchor;
      bestMinTrailing = minTrailing;
    }
  }
  if (bestScore < rows.length) return null;

  const parts = rows.map((row) => {
    const matched = matchedTrailing(row, bestAnchor);
    if (matched < 0) return { pre: [...row], trailing: [] as OcrSegment[] };
    return { pre: row.slice(0, matched), trailing: row.slice(matched) };
  });

  // Surplus trailing cells merge into the first kept trailing cell.
  for (const part of parts) {
    if (part.trailing.length > bestMinTrailing) {
      const surplus = part.trailing.slice(0, part.trailing.length - bestMinTrailing);
      const kept = part.trailing.slice(part.trailing.length - bestMinTrailing);
      kept[0] = {
        text: [surplus.map((seg) => seg.text).join(' '), kept[0].text].join(' ').replace(/\s+/g, ' ').trim(),
        x0: Math.min(...surplus.map((seg) => seg.x0), kept[0].x0),
        x1: Math.max(...surplus.map((seg) => seg.x1), kept[0].x1),
      };
      part.trailing = kept;
    }
  }

  // Leading columns that align across rows stay separate; the rest joins them.
  const minPre = Math.min(...parts.map((part) => part.pre.length));
  let leading = 0;
  for (let i = 0; i < minPre; i += 1) {
    const reference = parts[0].pre[i].x0;
    if (!parts.every((part) => Math.abs(part.pre[i].x0 - reference) <= tolerance)) break;
    leading = i + 1;
  }

  const joinSegs = (segs: OcrSegment[]): OcrSegment => ({
    text: segs.map((seg) => seg.text).join(' ').replace(/\s+/g, ' ').trim(),
    x0: Math.min(...segs.map((seg) => seg.x0)),
    x1: Math.max(...segs.map((seg) => seg.x1)),
  });

  return parts.map(({ pre, trailing }) => {
    const head = pre.slice(0, leading);
    const remainder = pre.slice(leading);
    if (remainder.length) {
      const merged = head.length
        ? [...head.slice(0, -1), joinSegs([...head.slice(-1), ...remainder])]
        : [joinSegs(remainder)];
      return [...merged, ...trailing];
    }
    return [...head, ...trailing];
  });
}

function isHeadingBand(band: LayoutBand, medianHeight: number, pageHeight: number): boolean {
  if (band.cells.length !== 1) return false;
  const text = band.cells[0];
  if (!text || text.length > 90 || band.lines[0].words.length > 14) return false;
  const height = boxHeight(band.bbox);
  return height > medianHeight * 1.18 || height >= pageHeight * 0.017;
}

/**
 * Deterministic reading-order layout for one OCR page: heading hierarchy,
 * label/value fields, aligned multi-row tables with a right-aligned numeric
 * column, print header/footer exclusion, and split-word repair.
 */
export function analyzeOcrPageLayout(rawLines: OcrLine[], pageWidth: number, pageHeight: number): OcrPageLayout {
  const preGaps = rawLines.flatMap((line) => wordGaps(line)).filter((gap) => gap > 0);
  const typicalSpace = median(preGaps) || Math.max(2, pageWidth * 0.008);
  const all = rawLines
    .filter((line) => line.text.trim())
    .map((line) => repairSplitWordsInLine(line, { typicalSpace }))
    .sort((a, b) => a.bbox.y0 - b.bbox.y0 || a.bbox.x0 - b.bbox.x0);
  const medianHeight = median(all.map((line) => boxHeight(line.bbox))) || pageHeight * 0.015 || 12;
  const excluded: OcrLine[] = [];
  const body = all.filter((line) => {
    if (looksLikePrintArtifact(line, pageWidth, pageHeight, medianHeight)) {
      excluded.push(line);
      return false;
    }
    return true;
  });

  // Band lines into visual rows by vertical overlap.
  const bands: LayoutBand[] = [];
  for (const line of body) {
    const band = bands[bands.length - 1];
    const overlaps = band?.lines.some((candidate) => {
      const overlap = verticalOverlap(candidate.bbox, line.bbox);
      return overlap > Math.min(boxHeight(candidate.bbox), boxHeight(line.bbox)) * 0.45;
    }) ?? false;
    if (band && overlaps) {
      band.lines.push(line);
      band.bbox = unionBox([band.bbox, line.bbox])!;
    } else {
      bands.push({ lines: [line], bbox: { ...line.bbox }, cells: [], cellXs: [], segments: [] });
    }
  }

  const minCutWidth = Math.max(3, typicalSpace);
  const alignmentTolerance = Math.max(10, pageWidth * 0.02);

  for (const band of bands) {
    const segments = bandSegments(band, minCutWidth, typicalSpace);
    band.segments = segments;
    band.cells = segments.map((segment) => segment.text);
    band.cellXs = segments.map((segment) => segment.x0);
  }

  const blocks: OcrLayoutBlock[] = [];
  let index = 0;
  let pendingLabel: { text: string; x0: number; y0: number; y1: number; pageNumber?: number } | null = null;

  const flushPendingLabel = () => {
    if (!pendingLabel) return;
    blocks.push({
      kind: 'text',
      bbox: { x0: pendingLabel.x0, y0: pendingLabel.y0, x1: pendingLabel.x0 + pendingLabel.text.length * 6, y1: pendingLabel.y1 },
      lines: [pendingLabel.text],
      heading: false,
      pageNumber: pendingLabel.pageNumber,
    });
    pendingLabel = null;
  };

  while (index < bands.length) {
    const band = bands[index];
    const single = band.cells.length === 1 ? { text: band.cells[0], x0: band.cellXs[0] } : null;

    // 1. Heading hierarchy.
    if (isHeadingBand(band, medianHeight, pageHeight)) {
      flushPendingLabel();
      blocks.push({ kind: 'text', bbox: band.bbox, lines: [band.cells[0]], heading: true, words: band.lines.flatMap((item) => item.words), pageNumber: band.lines[0].pageNumber });
      index += 1;
      continue;
    }

    // 2. Finish a label-above-value pair; a following label is flushed as text.
    if (pendingLabel && single) {
      const gap = band.bbox.y0 - pendingLabel.y1;
      if (gap < medianHeight * 3.2 && !isLabelCandidate(single.text)) {
        blocks.push({
          kind: 'fields',
          bbox: {
            x0: Math.min(pendingLabel.x0, band.bbox.x0),
            y0: pendingLabel.y0,
            x1: Math.max(pendingLabel.x0 + pendingLabel.text.length * 6, band.bbox.x1),
            y1: band.bbox.y1,
          },
          rows: [{ label: pendingLabel.text, value: single.text }],
          pageNumber: band.lines[0].pageNumber,
        });
        pendingLabel = null;
        index += 1;
        continue;
      }
      flushPendingLabel();
    }

    // 3. Aligned multi-row table detection (first + last cell columns align).
    const tableWindow: LayoutBand[] = [];
    for (let cursor = index; cursor < bands.length; cursor += 1) {
      const candidate = bands[cursor];
      if (candidate.cells.length < 2) break;
      if (isHeadingBand(candidate, medianHeight, pageHeight)) break;
      if (tableWindow.length) {
        const previous = tableWindow[tableWindow.length - 1];
        const leftAligned = alignWithin(candidate.cellXs[0], previous.cellXs[0], alignmentTolerance)
          && candidate.bbox.y0 - previous.bbox.y1 <= medianHeight * 2.5;
        const lastAligned = alignWithin(
          candidate.cellXs[candidate.cellXs.length - 1],
          previous.cellXs[previous.cellXs.length - 1],
          Math.max(alignmentTolerance, pageWidth * 0.08),
        );
        if (!leftAligned && !lastAligned) break;
      }
      tableWindow.push(candidate);
    }
    if (tableWindow.length >= 2) {
      const normalizedRows = normalizeTableRows(
        tableWindow.map((windowBand) => windowBand.segments),
        alignmentTolerance,
      );
      if (normalizedRows) {
        flushPendingLabel();
        const rows = normalizedRows.map((row) => row.map((segment) => segment.text));
        const numericRows = rows.filter((row) => numericCell(row[row.length - 1])).length;
        blocks.push({
          kind: 'table',
          bbox: unionBox(tableWindow.map((windowBand) => windowBand.bbox))!,
          rows,
          numericRightColumn: numericRows >= Math.ceil(rows.length / 2),
          boldRowIndexes: rows.map((row, rowIndex) => totalRow(row) ? rowIndex : -1).filter((rowIndex) => rowIndex >= 0),
          pageNumber: tableWindow[0].lines[0].pageNumber,
        });
        pendingLabel = null;
        index += tableWindow.length;
        continue;
      }
      flushPendingLabel();
    }

    // 4. Label/value fields on one band.
    if (band.cells.length === 2 && isLabelCandidate(band.cells[0]) && !isLabelCandidate(band.cells[1])) {
      flushPendingLabel();
      blocks.push({
        kind: 'fields',
        bbox: band.bbox,
        rows: [{ label: band.cells[0].replace(/:\s*$/, ''), value: band.cells[1] }],
        pageNumber: band.lines[0].pageNumber,
      });
      pendingLabel = null;
      index += 1;
      continue;
    }

    // 5. A short standalone label may pair with the next band's value line.
    if (single && isLabelCandidate(single.text)) {
      flushPendingLabel();
      pendingLabel = { text: single.text.replace(/:\s*$/, ''), x0: single.x0, y0: band.bbox.y0, y1: band.bbox.y1, pageNumber: band.lines[0].pageNumber };
      index += 1;
      continue;
    }
    flushPendingLabel();

    // 6. Ordinary text line(s), grouped when vertically adjacent.
    const run: OcrLine[] = [...band.lines];
    let lastIndex = index;
    for (let cursor = index + 1; cursor < bands.length; cursor += 1) {
      const candidate = bands[cursor];
      if (candidate.cells.length !== 1 || isHeadingBand(candidate, medianHeight, pageHeight)) break;
      if (candidate.bbox.y0 - run[run.length - 1].bbox.y1 > medianHeight * 0.85) break;
      run.push(...candidate.lines);
      lastIndex = cursor;
    }
    blocks.push({
      kind: 'text',
      bbox: unionBox(run.map((line) => line.bbox))!,
      lines: dedupeRunLines(run),
      heading: false,
      words: run.flatMap((line) => line.words),
      pageNumber: run[0].pageNumber,
    });
    index = lastIndex + 1;
  }
  flushPendingLabel();

  return { blocks, excluded: excluded.map((line) => line.text), pageWidth, pageHeight };
}

function dedupeRunLines(run: OcrLine[]): string[] {
  const lines: string[] = [];
  for (const line of run) {
    const text = line.text.trim();
    if (lines.length && lines[lines.length - 1] === text) continue;
    lines.push(text);
  }
  return lines;
}

/** Plain-text rendering of the analyzed layout (used for the free text export). */
export function layoutToText(layout: OcrPageLayout): string {
  const output: string[] = [];
  for (const block of layout.blocks) {
    if (block.kind === 'text') {
      if (block.heading) output.push('', block.lines.join(' '), '');
      else output.push(...block.lines);
    } else if (block.kind === 'fields') {
      for (const row of block.rows) output.push(`${row.label}: ${row.value}`);
    } else {
      for (const row of block.rows) output.push(row.join('\t'));
      output.push('');
    }
  }
  return output.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
