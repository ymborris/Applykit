import JSZip from 'jszip';
import {
  applyFindReplace,
  type FindReplaceOptions,
  type FindReplacePair,
} from '@/lib/find-replace';

const TEXT_EXTENSIONS = new Set(['txt', 'md', 'csv', 'xml', 'html', 'htm']);
const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

function extension(filename: string): string {
  return filename.split('.').pop()?.toLowerCase() ?? '';
}

function decodeXml(value: string): string {
  return value
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'").replace(/&amp;/g, '&')
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&#x([\da-f]+);/gi, (_, code: string) => String.fromCodePoint(Number.parseInt(code, 16)));
}

function encodeXml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

function transformDocxTextNodes(xml: string, transform: (value: string) => string): string {
  return xml.replace(/(<w:t(?:\s[^>]*)?>)([\s\S]*?)(<\/w:t>)/g, (_, open: string, text: string, close: string) => {
    return `${open}${encodeXml(transform(decodeXml(text)))}${close}`;
  });
}

async function replaceDocx(file: Blob, pairs: FindReplacePair[], options: FindReplaceOptions) {
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  let count = 0;
  const names = Object.keys(zip.files).filter((name) => name.startsWith('word/') && name.endsWith('.xml'));
  for (const name of names) {
    const entry = zip.file(name);
    if (!entry) continue;
    const xml = await entry.async('string');
    const transformed = transformDocxTextNodes(xml, (text) => {
      const result = applyFindReplace(text, pairs, options);
      count += result.count;
      return result.text;
    });
    zip.file(name, transformed);
  }
  return {
    blob: await zip.generateAsync({ type: 'blob', mimeType: DOCX_MIME }),
    count,
  };
}

/** Browser-local only: no file bytes are sent to an API by this module. */
export async function replaceFindReplaceFile(
  file: Blob,
  filename: string,
  pairs: FindReplacePair[],
  options: FindReplaceOptions = {},
): Promise<{ blob: Blob; count: number; text: string }> {
  const ext = extension(filename);
  if (ext === 'docx') {
    const result = await replaceDocx(file, pairs, options);
    return { ...result, text: '' };
  }
  if (!TEXT_EXTENSIONS.has(ext)) {
    throw new Error('Basic Find & Replace files support TXT, MD, CSV, XML, HTML, and DOCX. PDF mode is separate.');
  }
  const result = applyFindReplace(await file.text(), pairs, options);
  return {
    blob: new Blob([result.text], { type: file.type || 'text/plain' }),
    count: result.count,
    text: result.text,
  };
}

export async function previewFindReplaceFile(
  file: Blob,
  filename: string,
  pairs: FindReplacePair[],
  options: FindReplaceOptions = {},
): Promise<{ count: number; text: string }> {
  const result = await replaceFindReplaceFile(file, filename, pairs, options);
  if (result.text) return { count: result.count, text: result.text.slice(0, 12_000) };
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const chunks: string[] = [];
  for (const name of Object.keys(zip.files).filter((entry) => entry.startsWith('word/') && entry.endsWith('.xml'))) {
    const xml = await zip.file(name)?.async('string');
    if (!xml) continue;
    for (const match of xml.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g)) chunks.push(decodeXml(match[1]));
  }
  return { count: result.count, text: chunks.join(' ').slice(0, 12_000) };
}
