import {
  bilingualText,
  maskProtectedText,
  restoreProtectedText,
  splitMaskedForProvider,
  translateMarginCreditCost,
  unicodeLength,
  type GlossaryInput,
} from '@/lib/translate-text';
import { validateTargetLanguage } from '@/lib/translate-pdf';

export type TranslationProviderName = 'google' | 'microsoft';
export type TranslationProviderResult = {
  text: string;
  provider: TranslationProviderName;
  /** Null until a real spike measures provider cost; never inferred from list price. */
  measuredCostUsd: number | null;
};

export class TranslationProviderError extends Error {
  constructor(message: string, readonly status = 503) {
    super(message);
    this.name = 'TranslationProviderError';
  }
}

export class TranslateLockedError extends TranslationProviderError {
  constructor(message = 'Translate is locked until its measured-cost and layout spikes pass.') {
    super(message, 409);
    this.name = 'TranslateLockedError';
  }
}

type Environment = Record<string, string | undefined>;
type FetchImplementation = typeof fetch;

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' ? value as Record<string, unknown> : null;
}

async function readJson(response: Response): Promise<unknown> {
  try { return await response.json(); } catch { return null; }
}

function providerError(response: Response, body: unknown): TranslationProviderError {
  const root = asRecord(body);
  const error = asRecord(root?.error);
  const message = typeof error?.message === 'string' ? error.message : '';
  if (response.status === 401 || response.status === 403) return new TranslationProviderError('Translation provider authentication or permission failed.', 502);
  if (response.status === 429) return new TranslationProviderError('Translation provider rate limit reached; no output was created.', 429);
  if (/quota|limit|exceed/i.test(message)) return new TranslationProviderError('Translation provider quota or limit reached.', 429);
  return new TranslationProviderError(`Translation provider request failed (HTTP ${response.status}).`, 502);
}

async function fetchProvider(
  fetchImpl: FetchImplementation,
  url: string,
  init: RequestInit,
): Promise<unknown> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 45_000);
  try {
    const response = await fetchImpl(url, { ...init, signal: controller.signal });
    const body = await readJson(response);
    if (!response.ok) throw providerError(response, body);
    return body;
  } catch (caught) {
    if (caught instanceof TranslationProviderError) throw caught;
    if (caught instanceof Error && caught.name === 'AbortError') throw new TranslationProviderError('Translation provider timed out.', 504);
    throw new TranslationProviderError('Translation provider network request failed.', 502);
  } finally { clearTimeout(timeout); }
}

function googleText(body: unknown): string {
  const root = asRecord(body);
  const data = asRecord(root?.data);
  const translations = Array.isArray(data?.translations) ? data.translations : [];
  const first = asRecord(translations[0]);
  return typeof first?.translatedText === 'string' ? first.translatedText : '';
}

function microsoftText(body: unknown): string {
  if (!Array.isArray(body)) return '';
  const first = asRecord(body[0]);
  const translations = Array.isArray(first?.translations) ? first.translations : [];
  const translated = asRecord(translations[0]);
  return typeof translated?.text === 'string' ? translated.text : '';
}

/**
 * Dedicated translation APIs only. Source text is sent as data, never as an
 * instruction to a chat model. No API key is returned or written to workspace
 * files. Provider errors contain status classes, never response headers/keys.
 */
export async function translateWithProvider(input: {
  text: string;
  targetLanguage: string;
  provider?: TranslationProviderName;
  env?: Environment;
  fetchImpl?: FetchImplementation;
  glossary?: GlossaryInput[];
  doNotTranslate?: string[];
  preserveProtections?: boolean;
  outputMode?: 'translated' | 'bilingual';
}): Promise<TranslationProviderResult> {
  const env = input.env ?? process.env;
  const fetchImpl = input.fetchImpl ?? fetch;
  const source = input.text;
  if (!source.trim()) throw new TranslationProviderError('Enter source text to translate.', 400);
  if (unicodeLength(source) > 100_000) throw new TranslationProviderError('Translate source text is limited to 100,000 Unicode characters.', 400);
  const target = validateTargetLanguage(input.targetLanguage);
  const provider: TranslationProviderName = input.provider ?? (env.TRANSLATION_PROVIDER === 'microsoft' ? 'microsoft' : 'google');
  if (provider !== 'google' && provider !== 'microsoft') throw new TranslationProviderError('Choose Google or Microsoft Translate.', 400);
  const key = provider === 'google' ? env.GOOGLE_TRANSLATE_API_KEY?.trim() : env.MICROSOFT_TRANSLATE_API_KEY?.trim();
  if (!key) throw new TranslateLockedError(`No ${provider === 'google' ? 'Google' : 'Microsoft'} translation key is configured.`);

  const masked = input.preserveProtections === false
    ? { masked: source, values: [] as string[] }
    : maskProtectedText(source, input.glossary ?? [], input.doNotTranslate ?? []);
  const chunks = splitMaskedForProvider(masked);
  const translatedChunks: string[] = [];
  for (const chunk of chunks) {
    if (chunks.length > 1) {
      // Mask once before chunking. Recursive calls disable a second mask and
      // return translated-only chunks; the outer call restores every token.
      const result = await translateWithProvider({
        ...input, text: chunk, env, fetchImpl, provider,
        preserveProtections: false, outputMode: 'translated',
      });
      if (typeof result.text !== 'string' || !result.text) {
        throw new TranslationProviderError('The translation provider returned an empty chunk; no output was returned.', 502);
      }
      translatedChunks.push(result.text);
      continue;
    }
    if (provider === 'google') {
      // Google Translation v2 requires its API key as the key query parameter.
      // The URL is never logged or returned; source text remains in the body.
      const url = new URL('https://translation.googleapis.com/language/translate/v2');
      url.searchParams.set('key', key);
      const body = await fetchProvider(fetchImpl, url.toString(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ q: chunk, target, format: 'text' }),
      });
      translatedChunks.push(googleText(body));
    } else {
      const region = env.MICROSOFT_TRANSLATE_REGION?.trim();
      if (!region) throw new TranslateLockedError('Microsoft Translate region is not configured.');
      const url = new URL('https://api.cognitive.microsofttranslator.com/translate');
      url.searchParams.set('api-version', '3.0');
      url.searchParams.set('to', target);
      const body = await fetchProvider(fetchImpl, url.toString(), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Ocp-Apim-Subscription-Key': key,
          'Ocp-Apim-Subscription-Region': region,
          'X-ClientTraceId': crypto.randomUUID(),
        },
        body: JSON.stringify([{ Text: chunk }]),
      });
      translatedChunks.push(microsoftText(body));
    }
  }
  let translated = translatedChunks.join('');
  if (!translated.trim()) throw new TranslationProviderError('The translation provider returned an empty or unreadable response.', 502);
  if (masked.values.length) translated = restoreProtectedText(translated, masked);
  if (input.outputMode === 'bilingual') translated = bilingualText(source, translated);
  return { text: translated, provider, measuredCostUsd: null };
}

export function translationMarginDecision(measuredCostUsd: number | null): 1 | 2 | null {
  return translateMarginCreditCost(measuredCostUsd);
}
