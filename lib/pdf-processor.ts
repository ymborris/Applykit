import JSZip from 'jszip';

type PdfPage = {
  getTextContent(): Promise<{ items: Array<{ str?: unknown }> }>;
  getViewport(parameters: { scale: number }): { width: number; height: number };
  render(parameters: { canvasContext: CanvasRenderingContext2D; viewport: unknown }): { promise: Promise<void> };
  cleanup(): void;
};

type PdfDocument = {
  numPages: number;
  getPage(pageNumber: number): Promise<PdfPage>;
};

type PdfLoadingTask = {
  promise: Promise<PdfDocument>;
  destroy(): Promise<void>;
};

type PdfAssetUrls = {
  cMapUrl: string;
  iccUrl: string;
  standardFontDataUrl: string;
  wasmUrl: string;
};

export type PdfProcessingOptions = {
  /** Override the local asset root, primarily for non-browser runtimes and tests. */
  assetBaseUrl?: string;
  /** Password for an encrypted PDF, when the user explicitly supplies one. */
  password?: string;
  /** Render scale used by page images and OCR. Defaults to 2 for readable OCR. */
  renderScale?: number;
  /** Optional raster output format for compression/visual workflows. */
  imageType?: 'png' | 'jpeg';
  /** Limit rendered pages for lightweight previews; processing defaults to all pages. */
  pageLimit?: number;
  jpegQuality?: number;
};

type PdfJsModule = {
  getDocument(parameters: {
    data: Uint8Array;
    password?: string;
    cMapUrl: string;
    iccUrl: string;
    standardFontDataUrl: string;
    wasmUrl: string;
    useWorkerFetch: boolean;
    disableWorkerRendering: boolean;
  }): PdfLoadingTask;
};

type PdfWorkerGlobal = typeof globalThis & {
  pdfjsWorker?: { WorkerMessageHandler?: unknown };
};

let pdfJsPromise: Promise<PdfJsModule> | null = null;

async function loadPdfJs() {
  if (!pdfJsPromise) {
    pdfJsPromise = (async () => {
      const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs') as unknown as PdfJsModule;
      if (typeof window !== 'undefined') {
        const workerGlobal = globalThis as PdfWorkerGlobal;
        if (!workerGlobal.pdfjsWorker) {
          // Use PDF.js's local fake-worker implementation. The PDF bytes never
          // leave the browser and no worker script is fetched from a CDN.
          const worker = await import('pdfjs-dist/legacy/build/pdf.worker.mjs') as unknown as { WorkerMessageHandler?: unknown };
          workerGlobal.pdfjsWorker = { WorkerMessageHandler: worker.WorkerMessageHandler };
        }
      }
      return pdfjs;
    })().catch((error) => {
      pdfJsPromise = null;
      throw error;
    });
  }
  return pdfJsPromise;
}

function pdfAssetUrls(options: PdfProcessingOptions): PdfAssetUrls {
  const base = options.assetBaseUrl ?? (typeof window === 'undefined' ? 'node_modules/pdfjs-dist/' : '/pdfjs/');
  return {
    cMapUrl: `${base}cmaps/`,
    iccUrl: `${base}iccs/`,
    standardFontDataUrl: `${base}standard_fonts/`,
    wasmUrl: `${base}wasm/`,
  };
}

async function openPdf(file: Blob, options: PdfProcessingOptions = {}) {
  const pdfjs = await loadPdfJs();
  const data = new Uint8Array(await file.arrayBuffer());
  const task = pdfjs.getDocument({
    data,
    password: options.password,
    ...pdfAssetUrls(options),
    // Local assets are fetched by the main thread; this also works with the
    // bundled fake worker and avoids a second worker rendering pipeline.
    useWorkerFetch: false,
    disableWorkerRendering: true,
  });
  try {
    return { document: await task.promise, task };
  } catch (error) {
    await task.destroy();
    throw error;
  }
}

export type PdfPageText = { pageNumber: number; text: string };

export async function extractPdfPageTexts(file: Blob, options: PdfProcessingOptions = {}): Promise<PdfPageText[]> {
  const opened = await openPdf(file, options);
  const document = opened.document;
  try {
    const pages: PdfPageText[] = [];
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      try {
        const content = await page.getTextContent();
        const text = content.items.map((item) => typeof item.str === 'string' ? item.str : '').join(' ').replace(/\s+/g, ' ').trim();
        pages.push({ pageNumber, text });
      } finally {
        page.cleanup();
      }
    }
    return pages;
  } finally {
    await opened.task.destroy();
  }
}

export async function extractPdfText(file: Blob, options: PdfProcessingOptions = {}) {
  const pages = await extractPdfPageTexts(file, options);
  return pages.map((page) => `Page ${page.pageNumber}\n${page.text}`).join('\n\n');
}

export type PdfScanInspection = {
  pageCount: number;
  scannedPages: number;
  pages: Array<{ pageNumber: number; textCharacters: number; likelyScanned: boolean }>;
};

/**
 * Heuristic scan detection using selectable-text volume only. It never uploads
 * the PDF and does not claim to detect every image-only or hidden-OCR page.
 */
export async function inspectPdfScans(file: Blob, options: PdfProcessingOptions = {}): Promise<PdfScanInspection> {
  const opened = await openPdf(file, options);
  const pdf = opened.document;
  const pageCount = pdf.numPages;
  const pages: PdfScanInspection['pages'] = [];
  try {
    for (let pageNumber = 1; pageNumber <= pageCount; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      try {
        const content = await page.getTextContent();
        const textCharacters = content.items.reduce((total, item) => total + (typeof item.str === 'string' ? item.str.trim().length : 0), 0);
        pages.push({ pageNumber, textCharacters, likelyScanned: textCharacters < 20 });
      } finally {
        page.cleanup();
      }
    }
  } finally {
    await opened.task.destroy();
  }
  return { pageCount, scannedPages: pages.filter((page) => page.likelyScanned).length, pages };
}

export type RenderedPdfPage = {
  name: string;
  blob: Blob;
  width: number;
  height: number;
  pointWidth: number;
  pointHeight: number;
};

export async function renderPdfPages(file: Blob, options: PdfProcessingOptions = {}): Promise<RenderedPdfPage[]> {
  if (typeof document === 'undefined') throw new Error('Page rendering is only available in the browser.');
  const opened = await openPdf(file, options);
  const pdf = opened.document;
  const pages: RenderedPdfPage[] = [];
  const scale = options.renderScale ?? 2;
  if (!Number.isFinite(scale) || scale < 0.25 || scale > 4) throw new Error('Render scale must be between 0.25 and 4.');
  const pageLimit = options.pageLimit ?? pdf.numPages;
  if (!Number.isInteger(pageLimit) || pageLimit < 1) throw new Error('Page limit must be a positive whole number.');
  const pagesToRender = Math.min(pageLimit, pdf.numPages);
  const imageType = options.imageType ?? 'png';
  const quality = options.jpegQuality ?? 0.82;
  if (!Number.isFinite(quality) || quality < 0.1 || quality > 1) throw new Error('JPEG quality must be between 0.1 and 1.');
  try {
    for (let pageNumber = 1; pageNumber <= pagesToRender; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      try {
        const viewport = page.getViewport({ scale });
        const pointViewport = page.getViewport({ scale: 1 });
        const canvas = window.document.createElement('canvas');
        canvas.width = Math.max(1, Math.floor(viewport.width));
        canvas.height = Math.max(1, Math.floor(viewport.height));
        const context = canvas.getContext('2d');
        if (!context) throw new Error('This browser could not create a page canvas.');
        await page.render({ canvasContext: context, viewport }).promise;
        const mime = imageType === 'jpeg' ? 'image/jpeg' : 'image/png';
        const blob = await new Promise<Blob>((resolve, reject) => {
          canvas.toBlob((value) => value ? resolve(value) : reject(new Error('The page image could not be created.')), mime, quality);
        });
        const extension = imageType === 'jpeg' ? 'jpg' : 'png';
        pages.push({
          name: `page-${String(pageNumber).padStart(3, '0')}.${extension}`,
          blob,
          width: canvas.width,
          height: canvas.height,
          pointWidth: pointViewport.width,
          pointHeight: pointViewport.height,
        });
      } finally {
        page.cleanup();
      }
    }
    return pages;
  } finally {
    await opened.task.destroy();
  }
}

export async function pdfToImages(file: Blob, options: PdfProcessingOptions = {}) {
  const pages = await renderPdfPages(file, options);
  if (!pages.length) throw new Error('The PDF has no pages to export.');
  const zip = new JSZip();
  pages.forEach((page) => zip.file(page.name, page.blob));
  return zip.generateAsync({ type: 'blob' });
}
