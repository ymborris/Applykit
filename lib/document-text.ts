import JSZip from 'jszip';
import { recognizeImage, recognizePdf } from '@/lib/ocr';
import { inspectTextPdf } from '@/lib/pdf-text-editor';
import { unicodeSlice } from '@/lib/translate-text';

export const DOCUMENT_TRANSLATE_FORMATS = ['pdf', 'docx', 'xlsx', 'pptx', 'txt', 'md', 'html', 'csv', 'jpg', 'jpeg', 'png'] as const;
export type DocumentTranslateFormat = typeof DOCUMENT_TRANSLATE_FORMATS[number];

export type ExtractedDocumentText = {
  text: string;
  pages: string[];
  format: DocumentTranslateFormat;
  scannedPages: number;
  imageOnly: boolean;
};

function extension(filename: string): string {
  return filename.split('.').pop()?.toLowerCase() ?? '';
}

function decodeXml(value: string): string {
  return value.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'").replace(/&amp;/g, '&')
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&#x([\da-f]+);/gi, (_, code: string) => String.fromCodePoint(Number.parseInt(code, 16)));
}

async function zipText(file: Blob, expression: RegExp): Promise<string> {
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const chunks: string[] = [];
  for (const name of Object.keys(zip.files).filter((entry) => entry.endsWith('.xml'))) {
    const xml = await zip.file(name)?.async('string');
    if (!xml) continue;
    for (const match of xml.matchAll(expression)) chunks.push(decodeXml(match[1]));
  }
  return chunks.join('\n').trim();
}

async function extractDocx(file: Blob): Promise<string> {
  return zipText(file, /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g);
}

async function extractOfficeXml(file: Blob): Promise<string> {
  return zipText(file, /<(?:a:t|t)(?:\s[^>]*)?>([\s\S]*?)<\/(?:a:t|t)>/g);
}

export async function extractDocumentText(file: Blob, filename: string): Promise<ExtractedDocumentText> {
  const ext = extension(filename);
  if (!DOCUMENT_TRANSLATE_FORMATS.includes(ext as DocumentTranslateFormat)) {
    throw new Error('Choose PDF, DOCX, XLSX, PPTX, TXT, MD, HTML, CSV, JPG, or PNG.');
  }
  if (file.size > 25 * 1024 * 1024) throw new Error('Choose a file smaller than 25 MB.');
  const format = (ext === 'jpeg' ? 'jpg' : ext) as DocumentTranslateFormat;
  if (format === 'txt' || format === 'md' || format === 'html' || format === 'csv') {
    const text = await file.text();
    if (!text.trim()) throw new Error('The file contains no text.');
    return { text, pages: [text], format, scannedPages: 0, imageOnly: false };
  }
  if (format === 'docx' || format === 'xlsx' || format === 'pptx') {
    const text = format === 'docx' ? await extractDocx(file) : await extractOfficeXml(file);
    if (!text.trim()) throw new Error('No editable text was found in this Office file.');
    return { text, pages: [text], format, scannedPages: 0, imageOnly: false };
  }
  if (format === 'jpg' || format === 'png') {
    const result = await recognizeImage(file);
    if (!result.text.trim()) throw new Error('No readable text was found in this image. Try a clearer image.');
    return { text: result.text, pages: result.pages.map((page) => page.text), format, scannedPages: 1, imageOnly: false };
  }
  const inspection = await inspectTextPdf(file);
  let pages = inspection.pages.map((page) => page.text);
  let scannedPages = inspection.scannedPages;
  if (scannedPages > 0) {
    const recognized = await recognizePdf(file);
    pages = pages.map((text, index) => text.trim() ? text : recognized.pages[index]?.text ?? '');
  }
  const text = pages.join('\n\n');
  if (!text.trim()) throw new Error('This PDF appears to be image-only. Use the OCR tool first; no translation charge was made.');
  return { text, pages, format: 'pdf', scannedPages, imageOnly: inspection.scannedPages === inspection.pageCount };
}

export function firstDocumentPreview(document: ExtractedDocumentText): string {
  const firstPage = document.pages[0] ?? document.text;
  return unicodeSlice(firstPage, 0, 10_000);
}

export function documentTranslationBlocks(document: ExtractedDocumentText): string[] {
  if (document.format === 'pdf' && document.pages.length > 1) return document.pages;
  const characters = Array.from(document.text);
  const blocks: string[] = [];
  for (let start = 0; start < characters.length; start += 10_000) blocks.push(characters.slice(start, start + 10_000).join(''));
  return blocks.length ? blocks : [''];
}
