export const TRANSLATE_CHAR_BLOCK_SIZE = 10_000;
export const TRANSLATE_GUEST_MAX_CHARS = 1_000;
export const TRANSLATE_ACCOUNT_MAX_CHARS = 5_000;
export const TRANSLATE_ACCOUNT_DAILY_CHARS = 25_000;
export const TRANSLATE_PREVIEW_MAX_CHARS = 10_000;
export const TRANSLATE_PREVIEW_DAILY_LIMIT = 3;
export const TRANSLATE_MAX_SOURCE_CHARS = 100_000;

const TARGET_LANGUAGE_NAME = /^[\p{L}]+(?:[ -][\p{L}]+){0,3}$/u;
const TARGET_LANGUAGE_CODE = /^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8}){0,3}$/;
const TARGET_LANGUAGE_PROMPT_WORDS = /\b(?:ignore|instructions?|previous|system|prompt|return|json|markdown|supplied|follow|source|text)\b/i;

/** Validate language input as data, never as provider instructions. */
export function validateTargetLanguage(value: unknown): string {
  if (typeof value !== 'string') throw new Error('Choose a target language.');
  const language = value.trim();
  if (!language || language.length > 80 || /[\u0000-\u001F\u007F]/.test(language)
    || (!TARGET_LANGUAGE_NAME.test(language) && !TARGET_LANGUAGE_CODE.test(language))
    || TARGET_LANGUAGE_PROMPT_WORDS.test(language)) {
    throw new Error('Choose a valid target language name or code.');
  }
  return language;
}

export type TranslateQuote = {
  characters: number;
  words: number;
  blocks: number;
  creditCost: number | null;
  mode: 'free' | 'paid' | 'locked';
  reason: string;
};

/** Count Unicode code points, matching PostgreSQL char_length for normal text. */
export function unicodeLength(value: string): number {
  return Array.from(value).length;
}

export function unicodeSlice(value: string, start: number, length?: number): string {
  return Array.from(value).slice(start, length === undefined ? undefined : start + length).join('');
}

export function wordCount(value: string): number {
  return value.trim() ? value.trim().split(/\s+/u).length : 0;
}

export function translateBlockCount(characters: number): number {
  if (!Number.isSafeInteger(characters) || characters < 1) {
    throw new Error('Source text must contain at least one Unicode character.');
  }
  return Math.ceil(characters / TRANSLATE_CHAR_BLOCK_SIZE);
}

/** The addendum supersedes the old two-credit Translate-PDF minimum. */
export function translateMarginCreditCost(measuredCostUsd: number | null): 1 | 2 | null {
  if (measuredCostUsd === null || !Number.isFinite(measuredCostUsd) || measuredCostUsd < 0 || measuredCostUsd > 0.75) return null;
  return measuredCostUsd <= 0.35 ? 1 : 2;
}

export function translateCreditCost(blocks: number, measuredCostUsd: number | null = 0): number {
  if (!Number.isSafeInteger(blocks) || blocks < 1) throw new Error('Choose at least one Translate block.');
  const unit = translateMarginCreditCost(measuredCostUsd);
  if (unit === null) throw new Error('Translate is inactive because its measured cost is missing or above $0.75.');
  const total = blocks * unit;
  if (!Number.isSafeInteger(total)) throw new Error('The Translate block count is too large.');
  return total;
}

export function splitTranslateBlocks(value: string): string[] {
  const characters = unicodeLength(value);
  if (!characters) throw new Error('Enter source text to translate.');
  if (characters > TRANSLATE_MAX_SOURCE_CHARS) throw new Error(`Translate source text is limited to ${TRANSLATE_MAX_SOURCE_CHARS.toLocaleString('en-US')} characters per job.`);
  const blocks: string[] = [];
  for (let start = 0; start < characters; start += TRANSLATE_CHAR_BLOCK_SIZE) {
    blocks.push(unicodeSlice(value, start, TRANSLATE_CHAR_BLOCK_SIZE));
  }
  return blocks;
}

export function quoteTranslateText(input: {
  text?: string;
  characterCount?: number;
  measuredCostUsd?: number | null;
  file?: boolean;
  account?: boolean;
  dailyCharacters?: number;
}): TranslateQuote {
  const characters = input.text !== undefined ? unicodeLength(input.text) : input.characterCount;
  if (characters === undefined || !Number.isSafeInteger(characters) || characters < 1) {
    throw new Error('Source text must contain at least one Unicode character.');
  }
  if (characters > TRANSLATE_MAX_SOURCE_CHARS) throw new Error(`Translate source text is limited to ${TRANSLATE_MAX_SOURCE_CHARS.toLocaleString('en-US')} characters per job.`);
  const blocks = translateBlockCount(characters);
  const words = input.text === undefined ? 0 : wordCount(input.text);
  const dailyCharacters = input.dailyCharacters ?? 0;
  const withinRequest = input.account
    ? characters <= TRANSLATE_ACCOUNT_MAX_CHARS
    : characters <= TRANSLATE_GUEST_MAX_CHARS;
  const withinDailyAllowance = !input.account || dailyCharacters + characters <= TRANSLATE_ACCOUNT_DAILY_CHARS;
  const free = !input.file && withinRequest && withinDailyAllowance;
  const marginCost = input.measuredCostUsd === undefined ? null : input.measuredCostUsd;
  const unitCost = free ? 1 : translateMarginCreditCost(marginCost ?? null);
  const creditCost = free ? 0 : unitCost === null ? null : blocks * unitCost;
  const locked = !free && creditCost === null;
  return {
    characters,
    words,
    blocks,
    creditCost,
    mode: free ? 'free' : locked ? 'locked' : 'paid',
    reason: free
      ? 'Within the free on-screen allowance.'
      : locked
        ? 'Translate is locked until a measured provider cost and layout sample pass the margin gate.'
        : input.file
          ? 'File translation requires paid block authorization; only the first preview block is free.'
          : !withinRequest
            ? `This request exceeds the ${input.account ? TRANSLATE_ACCOUNT_MAX_CHARS.toLocaleString('en-US') : TRANSLATE_GUEST_MAX_CHARS.toLocaleString('en-US')}-character free request limit.`
            : 'The account daily free allowance has been reached.',
  };
}

export const TRANSLATE_LANGUAGES = [
  { code: 'en', name: 'English' },
  { code: 'fr', name: 'French' },
  { code: 'es', name: 'Spanish' },
  { code: 'de', name: 'German' },
  { code: 'pt', name: 'Portuguese' },
  { code: 'it', name: 'Italian' },
  { code: 'nl', name: 'Dutch' },
] as const;

export type DetectedLanguage = { code: string; name: string; confidence: 'low' | 'medium' | 'high' };

/** A small deterministic hint for the UI; the provider remains authoritative. */
export function detectSourceLanguage(value: string): DetectedLanguage {
  const text = value.toLocaleLowerCase();
  const profiles: Array<{ code: string; name: string; words: string[] }> = [
    { code: 'en', name: 'English', words: ['the', 'and', 'is', 'you', 'your', 'this', 'with', 'for'] },
    { code: 'fr', name: 'French', words: ['le', 'la', 'les', 'des', 'est', 'vous', 'votre', 'avec', 'pour'] },
    { code: 'es', name: 'Spanish', words: ['el', 'la', 'los', 'las', 'es', 'usted', 'su', 'con', 'para'] },
    { code: 'de', name: 'German', words: ['der', 'die', 'das', 'und', 'ist', 'sie', 'ihr', 'mit', 'für'] },
    { code: 'pt', name: 'Portuguese', words: ['o', 'a', 'os', 'as', 'é', 'você', 'seu', 'com', 'para'] },
    { code: 'it', name: 'Italian', words: ['il', 'lo', 'la', 'i', 'gli', 'è', 'tu', 'suo', 'con', 'per'] },
    { code: 'nl', name: 'Dutch', words: ['de', 'het', 'een', 'en', 'is', 'jij', 'uw', 'met', 'voor'] },
  ];
  const words = text.match(/[\p{L}\p{N}']+/gu) ?? [];
  const scores = profiles.map((profile) => ({
    ...profile,
    score: words.reduce((total, word) => total + (profile.words.includes(word) ? 1 : 0), 0),
  })).sort((a, b) => b.score - a.score);
  const best = scores[0];
  if (!best.score) return { code: 'und', name: 'Detect automatically', confidence: 'low' };
  const second = scores[1]?.score ?? 0;
  return {
    code: best.code,
    name: best.name,
    confidence: best.score >= 3 && best.score > second ? 'high' : best.score >= 2 ? 'medium' : 'low',
  };
}

export function languageName(code: string): string {
  return TRANSLATE_LANGUAGES.find((language) => language.code === code)?.name ?? code;
}

export type ProtectedMask = { masked: string; values: string[] };
export type GlossaryEntry = { source: string; target: string };
export type GlossaryInput = string | GlossaryEntry;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Mask URLs, markup, placeholders, product-like codes, and glossary terms. */
export function maskProtectedText(
  value: string,
  glossary: GlossaryInput[] = [],
  doNotTranslate: string[] = [],
): ProtectedMask {
  const values: string[] = [];
  const replacements = new Map<string, string>();
  const entries = glossary.map((entry) => typeof entry === 'string'
    ? { source: entry.trim(), target: entry.trim() }
    : { source: entry.source.trim(), target: entry.target.trim() })
    .filter((entry) => entry.source && entry.target);
  const dnt = new Set(doNotTranslate.map((term) => term.trim().toLocaleLowerCase()).filter(Boolean));
  for (const entry of entries) {
    const key = entry.source.toLocaleLowerCase();
    if (!dnt.has(key)) replacements.set(key, entry.target);
  }
  for (const term of doNotTranslate) {
    const trimmed = term.trim();
    if (trimmed) replacements.set(trimmed.toLocaleLowerCase(), trimmed);
  }
  const protect = (match: string) => {
    const index = values.length;
    values.push(replacements.get(match.toLocaleLowerCase()) ?? match);
    return `__APPLYKIT_PROTECTED_${index}__`;
  };
  const terms = [...new Set([...entries.map((entry) => entry.source), ...doNotTranslate]
    .map((term) => term.trim()).filter(Boolean))]
    .sort((a, b) => b.length - a.length)
    .map(escapeRegExp);
  const patterns = [
    // Protect literal token-like source text as well. Generated tokens are
    // inserted by this single replace pass and are never scanned again.
    String.raw`__APPLYKIT_PROTECTED_\d+__`,
    String.raw`https?://[^\s<>"']+`,
    String.raw`<\/?[A-Za-z][^>]*>`,
    String.raw`\{[^{}\r\n]+\}`,
    ...(terms.length ? terms : []),
    // Product codes are deliberately uppercase; do not protect ordinary lowercase prose.
    String.raw`\b[A-Z0-9]+(?:-[A-Z0-9]+)+\b`,
    String.raw`\b[A-Z]{2,}[A-Z0-9]*\d[A-Z0-9]*\b`,
  ];
  const masked = value.replace(new RegExp(patterns.join('|'), 'giu'), protect);
  return { masked, values };
}

export function restoreProtectedText(value: string, masked: ProtectedMask): string {
  const occurrences = new Map<number, number>();
  const restored = value.replace(/__APPLYKIT_PROTECTED_(\d+)__/g, (token, indexText: string) => {
    const index = Number(indexText);
    if (!Number.isSafeInteger(index) || index < 0 || index >= masked.values.length) {
      throw new Error('The translation provider returned an unknown protected token; no output was returned.');
    }
    occurrences.set(index, (occurrences.get(index) ?? 0) + 1);
    return masked.values[index];
  });
  for (let index = 0; index < masked.values.length; index += 1) {
    if (occurrences.get(index) !== 1) {
      throw new Error('The translation provider changed or duplicated a protected token; no output was returned.');
    }
  }
  return restored;
}

/**
 * Split an already-masked value without cutting a protected token. Ordinary
 * text is sliced by Unicode code point; token spans move intact to the next
 * provider request. The outer caller restores all tokens after joining chunks.
 */
export function splitMaskedForProvider(masked: ProtectedMask, maxCharacters = TRANSLATE_CHAR_BLOCK_SIZE): string[] {
  if (!Number.isSafeInteger(maxCharacters) || maxCharacters < 1) throw new Error('Provider chunk size must be positive.');
  if (!masked.masked) return [];
  const segments: Array<{ text: string; protected: boolean }> = [];
  let cursor = 0;
  for (const match of masked.masked.matchAll(/__APPLYKIT_PROTECTED_\d+__/g)) {
    const index = match.index ?? 0;
    if (index > cursor) segments.push({ text: masked.masked.slice(cursor, index), protected: false });
    segments.push({ text: match[0], protected: true });
    cursor = index + match[0].length;
  }
  if (cursor < masked.masked.length) segments.push({ text: masked.masked.slice(cursor), protected: false });

  const chunks: string[] = [];
  let current = '';
  let currentLength = 0;
  const flush = () => {
    if (current) chunks.push(current);
    current = '';
    currentLength = 0;
  };
  for (const segment of segments) {
    if (segment.protected) {
      const length = unicodeLength(segment.text);
      if (length > maxCharacters) throw new Error('A protected token exceeds the provider chunk size.');
      if (currentLength + length > maxCharacters) flush();
      current += segment.text;
      currentLength += length;
      continue;
    }
    const characters = Array.from(segment.text);
    let offset = 0;
    while (offset < characters.length) {
      const available = maxCharacters - currentLength;
      if (available === 0) { flush(); continue; }
      const count = Math.min(available, characters.length - offset);
      current += characters.slice(offset, offset + count).join('');
      currentLength += count;
      offset += count;
      if (currentLength === maxCharacters) flush();
    }
  }
  flush();
  return chunks;
}

export async function translatePreservingProtections(
  value: string,
  translator: (masked: string) => Promise<string>,
  glossary: GlossaryInput[] = [],
  doNotTranslate: string[] = [],
): Promise<string> {
  const masked = maskProtectedText(value, glossary, doNotTranslate);
  const translated = await translator(masked.masked);
  if (typeof translated !== 'string') throw new Error('The translation provider returned invalid text.');
  return restoreProtectedText(translated, masked);
}

export function bilingualText(source: string, translated: string): string {
  return `SOURCE\n${source}\n\n--- TRANSLATION ---\n${translated}`;
}
