import type { GlossaryInput } from '@/lib/translate-text';

export type TranslateRevisionInput = {
  text: string;
  targetLanguage: string;
  outputMode: 'translated' | 'bilingual';
  glossary?: GlossaryInput[];
  doNotTranslate?: string[];
};
export type TranslateRevisionMetadata = Omit<TranslateRevisionInput, 'text'>;

/** Keep trimming/deduplication identical to parseTranslateMetadata. */
export function normalizeTranslateRevisionMetadata(input: TranslateRevisionMetadata): TranslateRevisionMetadata {
  const glossary = (input.glossary ?? []).map((entry) => typeof entry === 'string'
    ? entry.trim()
    : { source: entry.source.trim(), target: entry.target.trim() });
  const doNotTranslate = [...new Set((input.doNotTranslate ?? []).map((entry) => entry.trim()))];
  return {
    targetLanguage: input.targetLanguage.trim(),
    outputMode: input.outputMode,
    glossary,
    doNotTranslate,
  };
}

/** Canonical JSON shared by the browser and server. */
export function translateRevisionPayload(input: TranslateRevisionInput): string {
  return JSON.stringify({ text: input.text, ...normalizeTranslateRevisionMetadata(input) });
}

/** Browser-safe SHA-256 binding for a paid Translate reservation. */
export async function translateSourceRevision(input: TranslateRevisionInput): Promise<string> {
  if (!globalThis.crypto?.subtle) throw new Error('Secure revision hashing is unavailable in this browser.');
  const bytes = new TextEncoder().encode(translateRevisionPayload(input));
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}
