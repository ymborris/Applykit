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
