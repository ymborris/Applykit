import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { parseTranslateMetadata, translateReservationHash, translateSourceRevisionHash } from '@/lib/server/translate-api';
import { translateRevisionPayload, translateSourceRevision } from '@/lib/translate-revision';

const revision = 'a'.repeat(64);

describe('Translate request binding', () => {
  it('validates metadata instead of silently accepting an invalid output mode', () => {
    expect(parseTranslateMetadata({ targetLanguage: 'fr', outputMode: 'bilingual', glossary: [{ source: 'ApplyKit', target: 'AppliKit' }], doNotTranslate: ['SKU-1'] })).toEqual({
      targetLanguage: 'fr', outputMode: 'bilingual', glossary: [{ source: 'ApplyKit', target: 'AppliKit' }], doNotTranslate: ['SKU-1'],
    });
    expect(() => parseTranslateMetadata({ targetLanguage: 'fr', outputMode: 'other' })).toThrow('translated-only');
    expect(() => parseTranslateMetadata({ targetLanguage: 'fr', glossary: [{ source: '', target: 'x' }] })).toThrow('source and target');
  });

  it('uses the same canonical source revision in the browser and server', async () => {
    const input = {
      text: 'Hello 😀', targetLanguage: ' fr ', outputMode: 'translated' as const,
      glossary: [{ source: ' ApplyKit ', target: ' AppliKit ' }],
      doNotTranslate: [' SKU-1 ', 'SKU-1'],
    };
    const serverHash = translateSourceRevisionHash(input);
    expect(serverHash).toBe(createHash('sha256').update(translateRevisionPayload(input)).digest('hex'));
    expect(await translateSourceRevision(input)).toBe(serverHash);
    expect(translateSourceRevisionHash({ ...input, text: 'Hullo 😀' })).not.toBe(serverHash);
    expect(translateSourceRevisionHash({ ...input, doNotTranslate: ['SKU-1'] })).toBe(serverHash);
  });

  it('binds the revision, character count, target, output mode, and protections', () => {
    const input = { revision, characterCount: 10_001, targetLanguage: 'fr', outputMode: 'translated' as const, glossary: [{ source: 'ApplyKit', target: 'AppliKit' }], doNotTranslate: ['SKU-1'] };
    const hash = translateReservationHash(input);
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
    expect(translateReservationHash(input)).toBe(hash);
    expect(translateReservationHash({ ...input, targetLanguage: 'es' })).not.toBe(hash);
    expect(translateReservationHash({ ...input, outputMode: 'bilingual' })).not.toBe(hash);
    expect(translateReservationHash({ ...input, characterCount: 10_000 })).not.toBe(hash);
    expect(translateReservationHash({ ...input, revision: 'b'.repeat(64) })).not.toBe(hash);
    expect(translateReservationHash({ ...input, doNotTranslate: ['SKU-2'] })).not.toBe(hash);
    expect(() => translateReservationHash({ ...input, revision: 'not-a-hash' })).toThrow('SHA-256');
  });
});
