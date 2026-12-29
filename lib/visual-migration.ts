import JSZip from 'jszip';
import {
  closeImageSource,
  imageHeight,
  imageWidth,
  loadImageFile,
} from '@/lib/image';
import { renderPdfPages, type PdfProcessingOptions } from '@/lib/pdf-processor';
import {
  deduplicateVisualRegions,
  intersectBox,
  regionsFromForeground,
  scaleBox,
  type VisualRegion,
} from '@/lib/ocr-layout';

export type VisualPageAnalysis = {
  pageNumber: number;
  blob: Blob;
  width: number;
  height: number;
  pointWidth: number;
  pointHeight: number;
  regions: VisualRegion[];
};

export type VisualAnalysisOptions = {
  pdf?: boolean;
  maxDetectionDimension?: number;
  minRegionArea?: number;
  pdfOptions?: PdfProcessingOptions;
};

function foregroundFromCanvas(context: CanvasRenderingContext2D, width: number, height: number): Uint8Array {
  const image = context.getImageData(0, 0, width, height).data;
  const foreground = new Uint8Array(width * height);
  const cornerLuminance: number[] = [];
  const sample = (x: number, y: number) => {
    const index = (y * width + x) * 4;
    cornerLuminance.push(0.2126 * image[index] + 0.7152 * image[index + 1] + 0.0722 * image[index + 2]);
  };
  sample(0, 0);
  sample(Math.max(0, width - 1), 0);
  sample(0, Math.max(0, height - 1));
  sample(Math.max(0, width - 1), Math.max(0, height - 1));
  const background = cornerLuminance.reduce((total, value) => total + value, 0) / cornerLuminance.length;
  for (let index = 0; index < width * height; index += 1) {
    const offset = index * 4;
    const alpha = image[offset + 3];
    const luminance = 0.2126 * image[offset] + 0.7152 * image[offset + 1] + 0.0722 * image[offset + 2];
    // This is deliberately a heuristic candidate detector, not an AI model.
    // It works best for scans with a light, relatively uniform background.
    foreground[index] = alpha > 32 && (Math.abs(luminance - background) > 42 || luminance < 105) ? 1 : 0;
  }
  return foreground;
}

async function analyzeSource(
  source: ImageBitmap | HTMLImageElement,
  blob: Blob,
  pageNumber: number,
  options: VisualAnalysisOptions,
): Promise<VisualPageAnalysis> {
  const sourceWidth = imageWidth(source);
  const sourceHeight = imageHeight(source);
  const maxDimension = options.maxDetectionDimension ?? 1200;
  const scale = Math.min(1, maxDimension / Math.max(1, sourceWidth, sourceHeight));
  const width = Math.max(1, Math.round(sourceWidth * scale));
  const height = Math.max(1, Math.round(sourceHeight * scale));
  const canvas = window.document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('This browser could not create a visual-analysis canvas.');
  context.drawImage(source, 0, 0, width, height);
  const foreground = foregroundFromCanvas(context, width, height);
  const detected = regionsFromForeground(width, height, foreground, pageNumber, {
    minArea: options.minRegionArea ?? 12,
    maxComponents: 350,
    horizontalGap: 8,
    verticalGap: 5,
  });
  const regions = deduplicateVisualRegions(detected.map((region) => ({
    ...region,
    bbox: scaleBox(region.bbox, { width, height }, { width: sourceWidth, height: sourceHeight }),
  })));
  return {
    pageNumber,
    blob,
    width: sourceWidth,
    height: sourceHeight,
    pointWidth: sourceWidth,
    pointHeight: sourceHeight,
    regions,
  };
}

async function analyzeRenderedPage(
  page: { blob: Blob; width: number; height: number; pointWidth: number; pointHeight: number },
  pageNumber: number,
  options: VisualAnalysisOptions,
): Promise<VisualPageAnalysis> {
  const source = await loadImageFile(page.blob);
  try {
    const analysis = await analyzeSource(source, page.blob, pageNumber, options);
    return { ...analysis, pointWidth: page.pointWidth, pointHeight: page.pointHeight };
  } finally {
    closeImageSource(source);
  }
}

/** Detect reviewable visual candidates without uploading the source file. */
export async function analyzeVisualFile(file: Blob, options: VisualAnalysisOptions = {}): Promise<VisualPageAnalysis[]> {
  if (typeof window === 'undefined') throw new Error('Visual analysis is only available in a browser.');
  if (options.pdf) {
    const pages = await renderPdfPages(file, options.pdfOptions);
    const analyses: VisualPageAnalysis[] = [];
    for (let index = 0; index < pages.length; index += 1) {
      analyses.push(await analyzeRenderedPage(pages[index], index + 1, options));
    }
    return analyses;
  }
  const source = await loadImageFile(file);
  try {
    return [await analyzeSource(source, file, 1, options)];
  } finally {
    closeImageSource(source);
  }
}

export async function cropVisualRegion(page: VisualPageAnalysis, region: VisualRegion): Promise<Blob> {
  const source = await loadImageFile(page.blob);
  try {
    const bounds = { x0: 0, y0: 0, x1: page.width, y1: page.height };
    const box = intersectBox(region.bbox, bounds);
    if (!box) throw new Error('A selected visual region is outside the page.');
    const width = Math.max(1, Math.round(box.x1 - box.x0));
    const height = Math.max(1, Math.round(box.y1 - box.y0));
    const canvas = window.document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('This browser could not create a crop canvas.');
    context.drawImage(source, box.x0, box.y0, width, height, 0, 0, width, height);
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('The visual region could not be exported.')), 'image/png');
    });
  } finally {
    closeImageSource(source);
  }
}

/**
 * Export only the regions explicitly selected by the user. The output is a ZIP
 * of cropped PNGs plus a manifest; it does not silently migrate every detected
 * element or upload the source document.
 */
export async function createVisualMigrationPack(
  pages: VisualPageAnalysis[],
  regions: VisualRegion[],
): Promise<Blob> {
  const selected = regions.filter((region) => region.included && !region.duplicateOf);
  if (!selected.length) throw new Error('Select at least one visual region to export.');
  const zip = new JSZip();
  const manifest: Array<Record<string, unknown>> = [];
  for (const region of selected) {
    const page = pages.find((candidate) => candidate.pageNumber === region.pageNumber);
    if (!page) throw new Error(`Page ${region.pageNumber} is not available for export.`);
    const blob = await cropVisualRegion(page, region);
    const file = `page-${String(region.pageNumber).padStart(3, '0')}/${region.id}.png`;
    zip.file(file, blob);
    manifest.push({
      file,
      pageNumber: region.pageNumber,
      kind: region.kind,
      bbox: region.bbox,
      note: 'Heuristic candidate; review the crop before reuse.',
    });
  }
  zip.file('manifest.json', `${JSON.stringify({
    format: 'ApplyKit visual region pack',
    regions: manifest,
    privacy: 'Only explicitly selected crops are included. No source document was uploaded.',
  }, null, 2)}\n`);
  return zip.generateAsync({ type: 'blob' });
}
