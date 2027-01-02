import { describe, expect, it, vi } from 'vitest';
import {
  maskProtectedText,
  restoreProtectedText,
  splitTranslateBlocks,
  translateCreditCost,
  translateMarginCreditCost,
  unicodeLength,
  quoteTranslateText,
  splitMaskedForProvider,
  translatePreservingProtections,
} from '@/lib/translate-text';
import { translateWithProvider } from '@/lib/server/translation-providers';
import { parseCsvRows, serializeCsvRows, translateCsvRows } from '@/lib/feed';
import {
  applyFindReplace,
  caseConvert,
  findReplaceMatches,
  removeDuplicateLines,
  sortLines,
  trimWhitespace,
} from '@/lib/find-replace';
import { translateBlocksForCharacters } from '@/src/lib/pass-caps';
import { creditCostForOutput } from '@/src/lib/monetization';

describe('Translate & Text character blocks', () => {
  it('counts Unicode code points and splits without splitting surrogate pairs', () => {
    const source = `A😀${'x'.repeat(9_998)}B`;
    expect(unicodeLength(source)).toBe(10_001);
    const blocks = splitTranslateBlocks(source);
    expect(blocks).toHaveLength(2);
    expect(blocks.map(unicodeLength)).toEqual([10_000, 1]);
    expect(blocks.join('')).toBe(source);
    expect(translateBlocksForCharacters(10_000)).toBe(1);
    expect(translateBlocksForCharacters(10_001)).toBe(2);
  });

  it('uses the addendum margin gate and minimum paid block', () => {
    expect(translateMarginCreditCost(null)).toBeNull();
    expect(translateMarginCreditCost(0.35)).toBe(1);
    expect(translateMarginCreditCost(0.36)).toBe(2);
    expect(translateMarginCreditCost(0.76)).toBeNull();
    expect(translateCreditCost(1, 0.30)).toBe(1);
    expect(translateCreditCost(3, 0.40)).toBe(6);
    expect(creditCostForOutput('translate_block', { characterCount: 10_001 })).toBe(2);
    expect(() => creditCostForOutput('translate_block', { pageCount: 10_001 })).toThrow('Unicode');
  });

  it('distinguishes free allowances from missing provider cost', () => {
    expect(quoteTranslateText({ text: 'hello', account: false })).toMatchObject({ mode: 'free', creditCost: 0, blocks: 1 });
    expect(quoteTranslateText({ text: 'hello', account: false, file: true })).toMatchObject({ mode: 'locked', creditCost: null });
    expect(quoteTranslateText({ text: 'hello', account: true, measuredCostUsd: 0.30 })).toMatchObject({ mode: 'free', creditCost: 0 });
  });
});

describe('provider chunk boundaries', () => {
  it('never splits protected tokens across provider requests', async () => {
    const source = `${'x'.repeat(9_990)}SKU-ABC-123😀${'y'.repeat(20_000)}`;
    const masked = maskProtectedText(source);
    const chunks = splitMaskedForProvider(masked);
    expect(chunks.join('')).toBe(masked.masked);
    expect(chunks.every((chunk) => unicodeLength(chunk) <= 10_000)).toBe(true);
    expect(chunks.some((chunk) => chunk.includes('__APPLYKIT_PROTECTED_'))).toBe(true);
    for (const chunk of chunks) {
      expect(chunk).not.toMatch(/__APPLYKIT_PROTECTED_(?:\d*)$/);
      expect(chunk).not.toMatch(/^\d+__/);
    }

    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as { q: string };
      return new Response(JSON.stringify({ data: { translations: [{ translatedText: body.q }] } }), { status: 200 });
    });
    const result = await translateWithProvider({
      text: source,
      targetLanguage: 'fr',
      env: { GOOGLE_TRANSLATE_API_KEY: 'test-key' },
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    expect(result.text).toBe(source);
    expect(fetchMock.mock.calls.length).toBeGreaterThan(1);
    const sent = fetchMock.mock.calls.map((call) => (JSON.parse(String((call[1] as RequestInit).body)) as { q: string }).q);
    expect(sent.join('')).toBe(masked.masked);
  });
});

describe('feed protection and CSV structure', () => {
  it('masks and restores URLs, tags, placeholders, product codes, and glossary terms', async () => {
    const source = 'Hello https://example.test/a?x=1 <b>{name}</b> SKU-ABC-123 ApplyKit';
    const masked = maskProtectedText(source, ['ApplyKit']);
    expect(masked.masked).not.toContain('https://');
    expect(masked.masked).not.toContain('{name}');
    expect(masked.masked).not.toContain('SKU-ABC-123');
    const restored = restoreProtectedText(masked.masked.replace('Hello', 'Bonjour'), masked);
    expect(restored).toContain('https://example.test/a?x=1');
    expect(restored).toContain('{name}');
    expect(restored).toContain('SKU-ABC-123');
    expect(restored).toContain('ApplyKit');
    expect(() => restoreProtectedText('missing tokens', masked)).toThrow('protected token');
  });

  it('keeps glossary mappings separate from do-not-translate terms', async () => {
    const translated = await translatePreservingProtections(
      'Hello ApplyKit ApplyKit',
      async (value) => value.replace('Hello', 'Bonjour'),
      [{ source: 'ApplyKit', target: 'AppliKit' }],
      ['ApplyKit'],
    );
    expect(translated).toBe('Bonjour ApplyKit ApplyKit');
    const mapped = await translatePreservingProtections(
      'ApplyKit',
      async (value) => value,
      [{ source: 'ApplyKit', target: 'AppliKit' }],
    );
    expect(mapped).toBe('AppliKit');
  });

  it('rejects duplicated or unknown protected tokens', () => {
    const masked = maskProtectedText('ApplyKit', ['ApplyKit']);
    expect(() => restoreProtectedText('__APPLYKIT_PROTECTED_0____APPLYKIT_PROTECTED_0__', masked)).toThrow('duplicated');
    expect(() => restoreProtectedText('__APPLYKIT_PROTECTED_99__', masked)).toThrow('unknown');
    expect(restoreProtectedText('__APPLYKIT_PROTECTED_0__', maskProtectedText('__APPLYKIT_PROTECTED_0__'))).toBe('__APPLYKIT_PROTECTED_0__');
  });

  it('preserves quoted CSV fields and translates only selected columns', async () => {
    const rows = parseCsvRows('name,sku,note\r\n"Hello, world",ABC-123,"line 1\nline 2"');
    expect(rows[1]).toEqual(['Hello, world', 'ABC-123', 'line 1\nline 2']);
    expect(serializeCsvRows(rows)).toContain('"Hello, world"');
    const translated = await translateCsvRows(rows, async (value) => value.replace('Hello', 'Bonjour'), { columns: [0], glossary: ['ABC-123'] });
    expect(translated[1][0]).toBe('Bonjour, world');
    expect(translated[1][1]).toBe('ABC-123');
    expect(translated[1][2]).toBe('line 1\nline 2');
  });
});

describe('browser-local Find & Replace', () => {
  it('supports plain, case-sensitive, whole-word, and regex modes with previews', () => {
    expect(applyFindReplace('Cat cat', [{ find: 'cat', replace: 'dog' }])).toEqual({ text: 'dog dog', count: 2 });
    expect(applyFindReplace('Cat cat', [{ find: 'cat', replace: 'dog' }], { caseSensitive: true })).toEqual({ text: 'Cat dog', count: 1 });
    expect(applyFindReplace('cat scatter cat', [{ find: 'cat', replace: 'dog' }], { wholeWord: true })).toEqual({ text: 'dog scatter dog', count: 2 });
    expect(applyFindReplace('a1 b22', [{ find: '([a-z])(\\d+)', replace: '$2$1' }], { regex: true }).text).toBe('1a 22b');
    expect(findReplaceMatches('one one', [{ find: 'one', replace: 'two' }])).toHaveLength(2);
  });

  it('enforces pair/input limits and provides deterministic cleanup tools', () => {
    expect(() => applyFindReplace('x'.repeat(100_001), [])).toThrow('100,000');
    expect(() => applyFindReplace('x', Array.from({ length: 51 }, () => ({ find: 'x', replace: 'y' })))).toThrow('50');
    expect(caseConvert('hello WORLD', 'title')).toBe('Hello World');
    expect(removeDuplicateLines('a\nb\na')).toBe('a\nb');
    expect(sortLines('b\na')).toBe('a\nb');
    expect(trimWhitespace(' a \n\n b ')).toBe('a\nb');
  });
});
