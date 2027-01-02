import { describe, expect, it } from 'vitest';
import { basicGrammarCheck } from '@/lib/students';

describe('accurate free-limit messaging', () => {
  it('names the exact limit and the actual word count, with the free/paid path', () => {
    const longText = Array.from({ length: 2100 }, (_, index) => `word${index}`).join(' ');
    expect(() => basicGrammarCheck(longText)).toThrowError('exceeded the free 2,000-word limit');
    expect(() => basicGrammarCheck(longText)).toThrowError('your text has 2,100 words');
    expect(() => basicGrammarCheck(longText)).toThrowError('Split the text and run it in parts');
    expect(() => basicGrammarCheck(longText)).toThrowError('open Pricing');
  });

  it('keeps the free check working within the limit', () => {
    const result = basicGrammarCheck('This are a test sentence with a repeated repeated word.');
    expect(result.wordCount).toBe(10);
  });
});
