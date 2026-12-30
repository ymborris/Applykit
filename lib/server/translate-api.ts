import { createHash } from 'node:crypto';
import type { User } from '@supabase/supabase-js';
import { ApiError } from '@/lib/api-error';
import { getRequestUser, getServerSupabase } from '@/lib/server-supabase';
import { validateTargetLanguage } from '@/lib/translate-pdf';
import { unicodeLength, type GlossaryInput } from '@/lib/translate-text';
import { TranslationProviderError } from '@/lib/server/translation-providers';
import {
  normalizeTranslateRevisionMetadata,
  translateRevisionPayload,
  type TranslateRevisionInput,
} from '@/lib/translate-revision';

export type TranslateInput = {
  text: string;
  targetLanguage: string;
  outputMode: 'translated' | 'bilingual';
  glossary: GlossaryInput[];
  doNotTranslate: string[];
};

export async function optionalRequestUser(request: Request): Promise<User | null> {
  const authorization = request.headers.get('authorization');
  if (!authorization) return null;
  if (!authorization.startsWith('Bearer ')) throw new ApiError('Invalid authorization header.', 401);
  return getRequestUser(request);
}

export function requestIpHash(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  const address = forwarded || request.headers.get('x-real-ip')?.trim() || 'unknown';
  const salt = process.env.APPLYKIT_RATE_LIMIT_SALT?.trim() || 'applykit-translate-rate-limit-v1';
  return createHash('sha256').update(`${salt}:${address}`).digest('hex');
}

export type TranslateMetadata = Omit<TranslateInput, 'text'>;

export function parseTranslateMetadata(body: unknown): TranslateMetadata {
  const value = body && typeof body === 'object' ? body as Record<string, unknown> : null;
  let targetLanguage: string;
  try { targetLanguage = validateTargetLanguage(value?.targetLanguage); }
  catch (caught) { throw new ApiError(caught instanceof Error ? caught.message : 'Choose a valid target language.', 400); }
  if (value?.outputMode !== undefined && value.outputMode !== 'translated' && value.outputMode !== 'bilingual') {
    throw new ApiError('Choose translated-only or bilingual output.', 400);
  }
  return {
    targetLanguage,
    outputMode: value?.outputMode === 'bilingual' ? 'bilingual' : 'translated',
    glossary: glossaryArray(value?.glossary),
    doNotTranslate: stringArray(value?.doNotTranslate, 'do-not-translate'),
  };
}

export function parseTranslateInput(body: unknown): TranslateInput {
  const value = body && typeof body === 'object' ? body as Record<string, unknown> : null;
  if (!value || typeof value.text !== 'string' || !value.text.trim()) throw new ApiError('Enter source text to translate.', 400);
  if (unicodeLength(value.text) > 100_000) throw new ApiError('Translate source text is limited to 100,000 Unicode characters.', 400);
  return { text: value.text, ...parseTranslateMetadata(body) };
}

function glossaryArray(value: unknown): GlossaryInput[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.length > 200) throw new ApiError('Glossary supports at most 200 entries.', 400);
  return value.map((entry): GlossaryInput => {
    if (typeof entry === 'string') {
      if (!entry.trim() || Array.from(entry).length > 200) throw new ApiError('Glossary terms must be non-empty strings of up to 200 characters.', 400);
      return entry.trim();
    }
    if (entry && typeof entry === 'object') {
      const record = entry as Record<string, unknown>;
      if (typeof record.source === 'string' && typeof record.target === 'string'
        && record.source.trim() && record.target.trim()
        && Array.from(record.source).length <= 200 && Array.from(record.target).length <= 200) {
        return { source: record.source.trim(), target: record.target.trim() };
      }
    }
    throw new ApiError('Each glossary entry needs source and target strings of up to 200 characters.', 400);
  });
}

function stringArray(value: unknown, label: string): string[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.length > 200 || value.some((entry) => typeof entry !== 'string' || !entry.trim() || Array.from(entry).length > 200)) {
    throw new ApiError(`${label} must contain at most 200 non-empty strings of up to 200 characters.`, 400);
  }
  return [...new Set((value as string[]).map((entry) => entry.trim()))];
}

export function parseGlossaryInput(body: unknown): { terms: GlossaryInput[]; doNotTranslate: string[] } {
  const value = body && typeof body === 'object' ? body as Record<string, unknown> : null;
  return {
    terms: glossaryArray(value?.terms ?? value?.glossary),
    doNotTranslate: stringArray(value?.doNotTranslate, 'do-not-translate'),
  };
}

export async function assertTranslateActive(supabase: ReturnType<typeof getServerSupabase>) {
  const { error } = await supabase.rpc('assert_translate_block_active', { p_unit: 'translate_block' });
  if (error) throw new ApiError('Translate is locked until its measured-cost, layout, budget, and owner activation gates pass.', 409);
}

export function translateApiError(caught: unknown): ApiError {
  if (caught instanceof ApiError) return caught;
  if (caught instanceof TranslationProviderError) return new ApiError(caught.message, caught.status);
  if (caught instanceof Error) {
    const message = caught.message;
    if (/rate limit|daily free|daily preview|guest free|account free|confirmed user|invalid Unicode|character count|target language|source text/i.test(message)) {
      return new ApiError(message, /rate limit|daily/i.test(message) ? 429 : 400);
    }
    if (/reservation|job|payload|in progress|budget|locked|inactive|tariff/i.test(message)) return new ApiError(message, 409);
    if (/insufficient credit/i.test(message)) return new ApiError('You do not have enough credits for this translation. Nothing was charged.', 402);
  }
  return new ApiError('The translation request could not be completed.', 500);
}

export function translateResponseError(caught: unknown): Response {
  const error = translateApiError(caught);
  return Response.json({ error: error.message }, { status: error.status });
}

export function translateContentHash(input: {
  downloadId: string;
  text: string;
  targetLanguage: string;
  outputMode: 'translated' | 'bilingual';
  glossary?: GlossaryInput[];
  doNotTranslate?: string[];
}): string {
  return createHash('sha256').update(JSON.stringify(input)).digest('hex');
}

/** Server-side equivalent of the browser's source revision hash. */
export function translateSourceRevisionHash(input: TranslateRevisionInput): string {
  return createHash('sha256').update(translateRevisionPayload(input)).digest('hex');
}

/** Hash the client revision together with server-validated pricing options. */
export function translateReservationHash(input: {
  revision: string;
  characterCount: number;
  targetLanguage: string;
  outputMode: 'translated' | 'bilingual';
  glossary?: GlossaryInput[];
  doNotTranslate?: string[];
}): string {
  if (!/^[a-f0-9]{64}$/.test(input.revision)) throw new ApiError('A SHA-256 source revision is required for paid Translate.', 400);
  if (!Number.isSafeInteger(input.characterCount) || input.characterCount < 1 || input.characterCount > 100_000) {
    throw new ApiError('A valid Unicode character count is required.', 400);
  }
  const metadata = normalizeTranslateRevisionMetadata(input);
  return createHash('sha256').update(JSON.stringify({
    revision: input.revision,
    characterCount: input.characterCount,
    ...metadata,
  })).digest('hex');
}
