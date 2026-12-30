import { translatePreservingProtections, type GlossaryInput } from '@/lib/translate-text';

/** Parse CSV without losing quoted delimiters, quotes, or embedded newlines. */
export function parseCsvRows(value: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let index = 0; index < value.length; index += 1) {
    const character = value[index];
    if (quoted) {
      if (character === '"' && value[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
      } else {
        field += character;
      }
    } else if (character === '"' && field.length === 0) {
      quoted = true;
    } else if (character === ',') {
      row.push(field);
      field = '';
    } else if (character === '\n' || character === '\r') {
      if (character === '\r' && value[index + 1] === '\n') index += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += character;
    }
  }
  if (quoted) throw new Error('The CSV contains an unclosed quoted field.');
  if (field.length || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

export function serializeCsvRows(rows: string[][]): string {
  return rows.map((row) => row.map((field) => {
    const value = String(field ?? '');
    return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
  }).join(',')).join('\r\n');
}

export type FeedTranslationOptions = {
  columns: number[];
  glossary?: GlossaryInput[];
  doNotTranslate?: string[];
};

/** Translate only selected columns; protected tokens and all other columns stay intact. */
export async function translateCsvRows(
  rows: string[][],
  translate: (value: string) => Promise<string>,
  options: FeedTranslationOptions,
): Promise<string[][]> {
  const columns = new Set(options.columns);
  if (![...columns].every((column) => Number.isSafeInteger(column) && column >= 0)) {
    throw new Error('Choose valid CSV columns.');
  }
  return Promise.all(rows.map(async (row) => Promise.all(row.map(async (field, index) => {
    if (!columns.has(index) || !field) return field;
    return translatePreservingProtections(field, translate, options.glossary ?? [], options.doNotTranslate ?? []);
  }))));
}

export function csvColumnNames(rows: string[][]): string[] {
  const headers = rows[0] ?? [];
  const width = Math.max(0, ...rows.map((row) => row.length));
  return Array.from({ length: width }, (_, index) => headers[index]?.trim() || `Column ${index + 1}`);
}
