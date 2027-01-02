import { renderPdfPages, type PdfProcessingOptions } from '@/lib/pdf-processor';
import {
  normalizeOcrBlocks,
  layoutOcrText,
  type OcrBlock,
  type OcrLine,
  type OcrWord,
} from '@/lib/ocr-layout';

export type OcrPage = {
  pageNumber: number;
  text: string;
  confidence: number;
  /** Rendered pixel dimensions, when available from the browser pipeline. */
  width?: number;
  height?: number;
  blocks?: OcrBlock[];
  lines?: OcrLine[];
  words?: OcrWord[];
  /** True when the proofreader rewrote this page's text (edits win over geometry). */
  edited?: boolean;
};

export type OcrResult = {
  text: string;
  pages: OcrPage[];
  confidence: number;
};

export type OcrProgress = {
  status: string;
  progress: number;
  pageNumber?: number;
  pageCount?: number;
};

type OcrProgressCallback = (progress: OcrProgress) => void;

type RawOcrPage = {
  text?: unknown;
  confidence?: unknown;
  blocks?: unknown;
};

type TesseractWorker = {
  recognize(
    image: Blob,
    options?: { rotateAuto?: boolean },
    output?: { text: boolean; blocks: boolean },
  ): Promise<{ data: RawOcrPage }>;
  terminate(): Promise<unknown>;
};

type TesseractModule = {
  OEM: { LSTM_ONLY: number };
  createWorker(
    language: string,
    oem: number,
    options: {
      workerPath: string;
      corePath: string;
      langPath: string;
      workerBlobURL: boolean;
      gzip: boolean;
      logger: (message: { status: string; progress: number }) => void;
    },
  ): Promise<TesseractWorker>;
};

export type OcrPageInput = {
  blob: Blob;
  width?: number;
  height?: number;
};

function combinePages(pages: OcrPage[]): OcrResult {
  const confidence = pages.length
    ? Math.round(pages.reduce((total, page) => total + page.confidence, 0) / pages.length)
    : 0;
  return {
    pages,
    confidence,
    text: pages.map((page) => `Page ${page.pageNumber}\n${page.text.trim()}`).join('\n\n'),
  };
}

export function combineOcrPages(pages: OcrPage[]): OcrResult {
  return combinePages(pages);
}

async function createLocalWorker(onProgress?: OcrProgressCallback) {
  if (typeof window === 'undefined' || typeof Worker === 'undefined') {
    throw new Error('OCR is only available in a browser with Web Worker support.');
  }
  const tesseract = await import('tesseract.js') as unknown as TesseractModule;
  return tesseract.createWorker('eng', tesseract.OEM.LSTM_ONLY, {
    workerPath: '/ocr/worker.min.js',
    corePath: '/ocr/core/',
    langPath: '/ocr/lang/',
    workerBlobURL: false,
    gzip: true,
    logger: (message) => onProgress?.({
      status: message.status,
      progress: Math.max(0, Math.min(1, message.progress)),
    }),
  });
}

async function blobDimensions(blob: Blob): Promise<{ width: number; height: number }> {
  if (typeof window === 'undefined') throw new Error('Image dimensions are only available in a browser.');
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(blob);
    try {
      return { width: bitmap.width, height: bitmap.height };
    } finally {
      bitmap.close();
    }
  }
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return { width: image.naturalWidth, height: image.naturalHeight };
  } finally {
    URL.revokeObjectURL(url);
  }
}

function normalizePage(
  data: RawOcrPage,
  pageNumber: number,
  input: OcrPageInput,
): OcrPage {
  const normalized = normalizeOcrBlocks(data.blocks, pageNumber, {
    width: input.width,
    height: input.height,
  });
  const geometricText = layoutOcrText(normalized.lines, normalized.pageWidth, normalized.pageHeight);
  const text = geometricText || (typeof data.text === 'string' && data.text.trim()
    ? data.text.trim()
    : normalized.blocks.map((block) => block.text).filter(Boolean).join('\n\n').trim());
  const confidence = Number(data.confidence);
  return {
    pageNumber,
    text,
    confidence: Number.isFinite(confidence)
      ? Math.max(0, Math.min(100, Math.round(confidence)))
      : Math.round(normalized.lines.reduce((total, line) => total + line.confidence, 0) / Math.max(1, normalized.lines.length)),
    width: input.width || normalized.pageWidth || undefined,
    height: input.height || normalized.pageHeight || undefined,
    blocks: normalized.blocks,
    lines: normalized.lines,
    words: normalized.words,
  };
}

async function recognizePages(
  images: OcrPageInput[],
  onProgress?: OcrProgressCallback,
): Promise<OcrResult> {
  if (!images.length) throw new Error('There are no pages to recognize.');
  const worker = await createLocalWorker(onProgress);
  const pages: OcrPage[] = [];
  try {
    for (let index = 0; index < images.length; index += 1) {
      const pageNumber = index + 1;
      const input = images[index];
      onProgress?.({
        status: `Recognizing page ${pageNumber} of ${images.length}`,
        progress: index / images.length,
        pageNumber,
        pageCount: images.length,
      });
      // Requesting blocks is essential: plain text alone cannot support
      // proofreading with geometry or visual-region migration.
      const result = await worker.recognize(input.blob, { rotateAuto: true }, { text: true, blocks: true });
      pages.push(normalizePage(result.data, pageNumber, input));
      onProgress?.({
        status: `Finished page ${pageNumber} of ${images.length}`,
        progress: (index + 1) / images.length,
        pageNumber,
        pageCount: images.length,
      });
    }
    return combinePages(pages);
  } finally {
    await worker.terminate();
  }
}

/** Recognize a scanned image locally with the version-pinned English model. */
export async function recognizeImage(
  file: Blob,
  onProgress?: OcrProgressCallback,
): Promise<OcrResult> {
  const dimensions = await blobDimensions(file);
  return recognizePages([{ blob: file, ...dimensions }], onProgress);
}

/** Render and recognize every PDF page locally, reusing one OCR worker. */
export async function recognizePdf(
  file: Blob,
  onProgress?: OcrProgressCallback,
  options: PdfProcessingOptions = {},
): Promise<OcrResult> {
  const rendered = await renderPdfPages(file, options);
  return recognizePages(rendered.map((page) => ({
    blob: page.blob,
    width: page.width,
    height: page.height,
  })), onProgress);
}
