import { describe, expect, it } from 'vitest';
import { TRANSLATE_ACCOUNT_MAX_CHARS, TRANSLATE_GUEST_MAX_CHARS, unicodeLength } from '@/lib/translate-text';

/** Mirror of the client helpers in components/translate-text-tool.tsx. */
function cutToAllowance(text: string, allowance: number): string {
  if (unicodeLength(text) <= allowance) return text;
  let cut = text.slice(0, allowance);
  const lastStop = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '), cut.lastIndexOf('\n'));
  if (lastStop > allowance * 0.5) cut = cut.slice(0, lastStop + 1);
  else {
    const lastSpace = cut.lastIndexOf(' ');
    if (lastSpace > allowance * 0.5) cut = cut.slice(0, lastSpace);
  }
  return cut;
}

function countWordsApprox(text: string): number {
  return text.split(/\s+/).filter(Boolean).length;
}

describe('partial free translation', () => {
  const longText = Array.from({ length: 400 }, (_, index) => `Sentence number ${index} ends here.`).join(' ');

  it('cuts guest text to the guest allowance at a sentence boundary', () => {
    const chunk = cutToAllowance(longText, TRANSLATE_GUEST_MAX_CHARS);
    expect(unicodeLength(chunk)).toBeLessThanOrEqual(TRANSLATE_GUEST_MAX_CHARS);
    expect(chunk.endsWith('.')).toBe(true);
    expect(unicodeLength(chunk)).toBeGreaterThan(TRANSLATE_GUEST_MAX_CHARS * 0.5);
    const remaining = unicodeLength(longText) - unicodeLength(chunk);
    expect(remaining).toBeGreaterThan(0);
  });

  it('cuts account text to the account allowance', () => {
    const chunk = cutToAllowance(longText, TRANSLATE_ACCOUNT_MAX_CHARS);
    expect(unicodeLength(chunk)).toBeLessThanOrEqual(TRANSLATE_ACCOUNT_MAX_CHARS);
  });

  it('does not cut text within the allowance', () => {
    const short = 'Short text.';
    expect(cutToAllowance(short, TRANSLATE_GUEST_MAX_CHARS)).toBe(short);
  });

  it('counts words for the exact upsell message', () => {
    const chunk = cutToAllowance(longText, TRANSLATE_GUEST_MAX_CHARS);
    const message = `We translated only the first ${unicodeLength(chunk).toLocaleString('en-US')} of ${unicodeLength(longText).toLocaleString('en-US')} Unicode characters (about ${countWordsApprox(chunk).toLocaleString('en-US')} of ${countWordsApprox(longText).toLocaleString('en-US')} words)`;
    expect(message).toMatch(/We translated only the first [\d,]+ of [\d,]+ Unicode characters/);
    expect(message).not.toContain('NaN');
  });
});
