import { StandardFonts, type PDFDocument, type PDFFont } from 'pdf-lib';

export type PdfFontBytes = {
  regular?: Uint8Array;
  bold?: Uint8Array;
};

export type PdfFontOptions = {
  /** Optional font data for non-browser runtimes and tests. */
  fontBytes?: PdfFontBytes;
};

export type EmbeddedPdfFonts = {
  regular: PDFFont;
  bold: PDFFont;
};

/** Remove only control characters; visible Unicode text must be preserved. */
export function sanitizePdfText(value: string): string {
  return value
    .replace(/\r/g, '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
}

function needsEmbeddedFont(value: string): boolean {
  // Standard PDF fonts are sufficient for plain ASCII. Use an embedded font
  // for accents, typographic punctuation, and other Unicode characters.
  return /[^\x09\x0A\x20-\x7E]/.test(value);
}

async function loadFontBytes(style: 'Regular' | 'Bold'): Promise<Uint8Array> {
  if (typeof window === 'undefined') {
    // Node tests and server-side generation use the same pinned local asset;
    // the browser branch below fetches it from the public directory instead.
    const { readFile } = await import(/* webpackIgnore: true */ 'node:fs/promises');
    return new Uint8Array(await readFile(`public/pdfjs/standard_fonts/LiberationSans-${style}.ttf`));
  }
  const response = await fetch(`/pdfjs/standard_fonts/LiberationSans-${style}.ttf`);
  if (!response.ok) throw new Error('The local PDF font could not be loaded.');
  return new Uint8Array(await response.arrayBuffer());
}

/** Embed a Unicode font only when the document needs characters beyond ASCII. */
export async function embedPdfFonts(
  document: PDFDocument,
  text: string,
  options: PdfFontOptions = {},
): Promise<EmbeddedPdfFonts> {
  if (!needsEmbeddedFont(text)) {
    return {
      regular: await document.embedFont(StandardFonts.Helvetica),
      bold: await document.embedFont(StandardFonts.HelveticaBold),
    };
  }

  const fontkitModule = await import('@pdf-lib/fontkit') as unknown as {
    default: Parameters<PDFDocument['registerFontkit']>[0];
  };
  document.registerFontkit(fontkitModule.default);
  const regularBytes = options.fontBytes?.regular ?? await loadFontBytes('Regular');
  const boldBytes = options.fontBytes?.bold ?? await loadFontBytes('Bold');
  return {
    regular: await document.embedFont(regularBytes, { subset: true }),
    bold: await document.embedFont(boldBytes, { subset: true }),
  };
}
