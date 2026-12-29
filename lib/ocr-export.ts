import type { OcrResult } from '@/lib/ocr';
import type { VisualPageAnalysis } from '@/lib/visual-migration';
import type { VisualRegion } from '@/lib/ocr-layout';

/** Remove only control characters that make document editors unreliable. */
export function proofreadOcrText(value: string): string {
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/[ \t]+$/gm, '')
    .trim();
}

/** Build an editable DOCX from the user's proofread OCR pages. */
export async function ocrResultToDocx(result: Pick<OcrResult, 'pages'>): Promise<Blob> {
  if (!result.pages.length) throw new Error('There are no OCR pages to export.');
  const { Document, Packer, Paragraph, TextRun } = await import('docx');
  const children = result.pages.flatMap((page) => {
    const lines = proofreadOcrText(page.text).split('\n');
    return [
      new Paragraph({ children: [new TextRun({ text: `Page ${page.pageNumber}`, bold: true })] }),
      ...lines.map((line) => new Paragraph({ children: [new TextRun({ text: line || ' ' })] })),
      new Paragraph({ children: [new TextRun({ text: ' ' })] }),
    ];
  });
  const document = new Document({
    creator: 'ApplyKit',
    title: 'Proofread OCR document',
    description: 'Created locally from browser OCR and user-proofread text.',
    sections: [{ properties: {}, children }],
  });
  return Packer.toBlob(document);
}

/**
 * Build a reviewed Word reproduction with explicitly approved visual crops.
 * The text remains editable and selected images/stamps are inserted in reading
 * order when line geometry is available; no unreviewed detection is included.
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
  const { Document, Packer, Paragraph, TextRun, ImageRun } = await import('docx');
  const { cropVisualRegion } = await import('@/lib/visual-migration');
  const children: InstanceType<typeof Paragraph>[] = [];

  async function addVisual(region: VisualRegion, pageNumber: number) {
    const analysis = pages.find((candidate) => candidate.pageNumber === pageNumber);
    if (!analysis) throw new Error(`Page ${pageNumber} visual analysis is not available. Detect the regions again before export.`);
    const blob = await cropVisualRegion(analysis, region);
    const boxWidth = Math.max(1, region.bbox.x1 - region.bbox.x0);
    const boxHeight = Math.max(1, region.bbox.y1 - region.bbox.y0);
    const width = Math.min(500, Math.max(80, Math.round(boxWidth)));
    const height = Math.min(600, Math.max(1, Math.round(width * boxHeight / boxWidth)));
    children.push(new Paragraph({ children: [new ImageRun({
      data: new Uint8Array(await blob.arrayBuffer()),
      type: 'png',
      transformation: { width, height },
    })] }));
    children.push(new Paragraph({ children: [new TextRun({ text: `Reviewed ${region.kind} · page ${pageNumber}`, italics: true })] }));
  }

  for (const page of result.pages) {
    children.push(new Paragraph({ children: [new TextRun({ text: `Page ${page.pageNumber}`, bold: true })] }));
    const lines = proofreadOcrText(page.text).split('\n');
    const pageRegions = selected.filter((region) => region.pageNumber === page.pageNumber);
    const textEntries = lines.map((text, index) => ({
      kind: 'text' as const,
      text,
      y: page.lines?.[index]?.bbox.y0 ?? Number.MAX_SAFE_INTEGER,
    }));
    const visualEntries = pageRegions.map((region) => ({ kind: 'region' as const, region, y: region.bbox.y0 }));
    const canInterleave = Boolean(page.lines?.length) && page.lines?.length === lines.length;
    const entries = canInterleave
      ? [...textEntries, ...visualEntries].sort((a, b) => a.y - b.y || (a.kind === 'region' ? -1 : 1))
      : [...textEntries, ...visualEntries];
    for (const entry of entries) {
      if (entry.kind === 'text') children.push(new Paragraph({ children: [new TextRun({ text: entry.text || ' ' })] }));
      else await addVisual(entry.region, page.pageNumber);
    }
    children.push(new Paragraph({ children: [new TextRun({ text: ' ' })] }));
  }

  const document = new Document({
    creator: 'ApplyKit',
    title: 'Reviewed OCR document with visual elements',
    description: 'Proofread OCR text and explicitly reviewed visual crops created locally in ApplyKit.',
    sections: [{ properties: {}, children }],
  });
  return Packer.toBlob(document);
}
