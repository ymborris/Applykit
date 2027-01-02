import type { Profile } from '@/lib/profile';
import { extractPdfText } from '@/lib/pdf-processor';
import { recognizeImage, recognizePdf } from '@/lib/ocr';

export type ExtractableProfileField =
  | 'fullName'
  | 'email'
  | 'phone'
  | 'location'
  | 'profession'
  | 'headline'
  | 'summary'
  | 'experience'
  | 'skills'
  | 'education';

export type ExtractedDocument = {
  name: string;
  text: string;
  method: 'PDF text' | 'DOCX text' | 'local OCR' | 'plain text';
  candidates: Partial<Profile>;
};

export type DocumentExtractionProgress = (status: string) => void;

function clean(value: string, maxLength = 2000): string {
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/[ \t]+$/gm, '')
    .trim()
    .slice(0, maxLength);
}

function labeledValue(lines: string[], labels: string[]): string {
  const expression = new RegExp(`^(?:${labels.join('|')})\\s*[:\\-]\\s*(.+)$`, 'i');
  for (const line of lines) {
    const match = line.match(expression);
    if (match?.[1]) return clean(match[1]);
  }
  return '';
}

function sectionValue(lines: string[], headings: string[]): string {
  const headingExpression = new RegExp(`^(?:${headings.join('|')})\\s*:?\\s*(.*)$`, 'i');
  const nextHeading = /^(?:profile|summary|objective|experience|employment|work history|duties|skills|technical skills|competencies|education|qualification|degrees|contact|personal details|references)\b/i;
  for (let index = 0; index < lines.length; index += 1) {
    const match = lines[index].match(headingExpression);
    if (!match) continue;
    const first = clean(match[1] || '');
    if (first) return first;
    const collected: string[] = [];
    for (let next = index + 1; next < lines.length; next += 1) {
      if (nextHeading.test(lines[next])) break;
      collected.push(lines[next]);
    }
    return clean(collected.join('\n'));
  }
  return '';
}

/**
 * Conservatively map labeled document text to profile fields. This never uses
 * AI and never guesses an unlabeled name, degree, date, or duration.
 */
export function extractProfileCandidates(text: string): Partial<Profile> {
  const lines = text.replace(/\r/g, '').split('\n').map((line) => line.trim()).filter(Boolean);
  const candidates: Partial<Profile> = {};
  const assign = (field: ExtractableProfileField, value: string) => {
    const cleaned = clean(value);
    if (cleaned) candidates[field] = cleaned;
  };

  const email = text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)?.[0];
  if (email) assign('email', email);

  const givenName = labeledValue(lines, ['given name', 'first name']);
  const familyName = labeledValue(lines, ['surname', 'family name', 'last name']);
  const fullName = labeledValue(lines, ['full name', 'name']) || [givenName, familyName].filter(Boolean).join(' ');
  if (fullName && fullName.length <= 100 && !fullName.includes('@')) assign('fullName', fullName);

  assign('phone', labeledValue(lines, ['phone', 'mobile', 'telephone', 'tel']));
  assign('location', labeledValue(lines, ['location', 'address', 'city', 'country']));
  assign('profession', labeledValue(lines, ['profession', 'occupation', 'target role', 'job title']));
  assign('headline', labeledValue(lines, ['headline', 'professional headline']));
  assign('summary', labeledValue(lines, ['profile summary', 'summary', 'objective']) || sectionValue(lines, ['profile summary', 'summary', 'objective']));
  assign('experience', labeledValue(lines, ['experience', 'professional experience', 'employment', 'work history', 'duties']) || sectionValue(lines, ['experience', 'professional experience', 'employment', 'work history', 'duties']));
  assign('skills', labeledValue(lines, ['skills', 'technical skills', 'competencies', 'core competencies']) || sectionValue(lines, ['skills', 'technical skills', 'competencies', 'core competencies']));
  assign('education', labeledValue(lines, ['education', 'qualification', 'degrees']) || sectionValue(lines, ['education', 'qualification', 'degrees']));
  return candidates;
}

function fileName(file: Blob): string {
  return 'name' in file && typeof file.name === 'string' ? file.name : 'document';
}

export type JobPostingCandidates = { jobTitle: string; company: string };

/** Deterministic labeled extraction from a pasted or uploaded job posting. */
export function extractJobPostingCandidates(text: string): JobPostingCandidates {
  const lines = text.replace(/\r/g, '').split('\n').map((line) => line.trim()).filter(Boolean);
  return {
    jobTitle: labeledValue(lines, ['job title', 'position', 'role', 'title', 'vacancy']),
    company: labeledValue(lines, ['company', 'employer', 'organisation', 'organization']),
  };
}

/** Extract a PDF, DOCX, or image entirely in the browser. */
export async function extractDocumentLocally(
  file: Blob,
  onProgress?: DocumentExtractionProgress,
): Promise<ExtractedDocument> {
  const name = fileName(file);
  const lowerName = name.toLowerCase();
  const isPdf = file.type === 'application/pdf' || lowerName.endsWith('.pdf');
  const isDocx = lowerName.endsWith('.docx') || file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  const isImage = file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(lowerName);
  const isPlainText = file.type.startsWith('text/') || /\.(txt|md|markdown|bib|ris)$/i.test(lowerName);
  if (!isPdf && !isDocx && !isImage && !isPlainText) throw new Error('Choose a PDF, DOCX, TXT, or image document.');

  let text = '';
  let method: ExtractedDocument['method'];
  if (isPdf) {
    onProgress?.('Reading selectable PDF text locally');
    text = await extractPdfText(file);
    if (!text.replace(/Page \d+|\s/g, '').trim()) {
      onProgress?.('No selectable text found; running local OCR');
      const recognized = await recognizePdf(file, (progress) => onProgress?.(progress.status));
      text = recognized.text;
      method = 'local OCR';
    } else {
      method = 'PDF text';
    }
  } else if (isDocx) {
    onProgress?.('Reading DOCX text locally');
    const { extractDocxText } = await import('@/lib/document-conversion');
    text = await extractDocxText(file);
    method = 'DOCX text';
  } else if (isPlainText) {
    onProgress?.('Reading plain text locally');
    text = await file.text();
    method = 'plain text';
  } else {
    onProgress?.('Running local OCR on the image');
    const recognized = await recognizeImage(file, (progress) => onProgress?.(progress.status));
    text = recognized.text;
    method = 'local OCR';
  }

  text = clean(text, 20000);
  if (!text) throw new Error('No readable text was found. Try a clearer scan or a document with selectable text.');
  return { name, text, method, candidates: extractProfileCandidates(text) };
}
