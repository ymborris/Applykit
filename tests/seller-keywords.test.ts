import { describe, expect, it } from 'vitest';
import {
  analyzeKeywordBatch,
  analyzeSellerKeywords,
  classifyKeywordIntent,
  generateSellerKeywordIdeas,
  parseKeywordList,
  sellerKeywordBatchToCsv,
  sellerKeywordIdeasToCsv,
} from '@/lib/niche-keywords';

describe('Seller keyword research workspace', () => {
  it('keeps draft coverage deterministic and normalizes repeated terms', () => {
    const result = analyzeSellerKeywords('Café café cotton tote with organic cotton', 'cotton tote organic cotton');
    expect(result.score).toBeGreaterThan(0);
    expect(result.matchedTerms).toContain('cotton');
    expect(result.repeatedTerms).toContain('cafe');
    expect(result.repeatedTerms).toContain('cotton');
  });

  it('labels wording intent hints without claiming live search intent', () => {
    expect(classifyKeywordIntent('how to make a cotton tote').label).toBe('Informational');
    expect(classifyKeywordIntent('best cotton tote').label).toBe('Commercial');
    expect(classifyKeywordIntent('buy cotton tote').label).toBe('Transactional');
    expect(classifyKeywordIntent('Etsy login').label).toBe('Navigational');
    expect(classifyKeywordIntent('cotton tote').label).toBe('Unclear');
    expect(classifyKeywordIntent('cotton tote').basis).toContain('not a search-intent classification');
  });

  it('generates deterministic, unique editorial ideas across useful categories', () => {
    const first = generateSellerKeywordIdeas('cotton tote', 'organic cotton zip pocket');
    const second = generateSellerKeywordIdeas('cotton tote', 'organic cotton zip pocket');
    expect(first).toEqual(second);
    expect(first.length).toBeGreaterThan(5);
    expect(new Set(first.map((idea) => idea.keyword.toLowerCase())).size).toBe(first.length);
    expect(new Set(first.map((idea) => idea.category))).toEqual(new Set(['Related', 'Long-tail', 'Question', 'Comparison']));
    expect(first.some((idea) => idea.keyword.includes('organic'))).toBe(true);
    expect(first.every((idea) => idea.source === 'ApplyKit editorial template')).toBe(true);
    expect(first.every((idea) => idea.intentBasis.includes('heuristic'))).toBe(true);
    expect(() => generateSellerKeywordIdeas(' ')).toThrow('seed keyword');
  });

  it('parses lists, CSV first columns, quoted keywords, and duplicates safely', () => {
    expect(parseKeywordList('cotton tote, linen apron')).toEqual(['cotton tote', 'linen apron']);
    expect(parseKeywordList('keyword\ncotton tote\nCotton Tote\nlinen apron')).toEqual(['cotton tote', 'linen apron']);
    expect(parseKeywordList('keyword,volume\n"cotton, tote",100\nlinen apron,50')).toEqual(['cotton, tote', 'linen apron']);
    expect(() => parseKeywordList('')).toThrow('at least one');
    expect(() => parseKeywordList(Array.from({ length: 101 }, (_, index) => `keyword ${index}`).join('\n'))).toThrow('100');
  });

  it('analyzes bulk keywords locally and only calculates coverage with themes', () => {
    const withThemes = analyzeKeywordBatch(['cotton tote', 'buy cotton tote'], 'organic cotton');
    expect(withThemes).toHaveLength(2);
    expect(withThemes[0].themeCoverage).toBe(50);
    expect(withThemes[0].matchedTerms).toContain('cotton');
    expect(withThemes[0].missingTerms).toContain('organic');
    expect(withThemes[1].intentHint).toBe('Transactional');
    expect(withThemes.every((row) => row.source === 'ApplyKit local heuristic')).toBe(true);

    const withoutThemes = analyzeKeywordBatch(['cotton tote']);
    expect(withoutThemes[0].themeCoverage).toBeNull();
    expect(withoutThemes[0].matchedTerms).toEqual([]);
  });

  it('exports CSV with methodology labels and spreadsheet-formula protection', () => {
    const ideas = generateSellerKeywordIdeas('cotton tote');
    const ideaCsv = sellerKeywordIdeasToCsv(ideas);
    expect(ideaCsv).toContain('keyword,category,intent_hint,intent_basis,source');
    expect(ideaCsv).toContain('ApplyKit editorial template');

    const batchCsv = sellerKeywordBatchToCsv(analyzeKeywordBatch(['=2+2', 'cotton, tote'], 'organic cotton'));
    expect(batchCsv).toContain("'=2+2");
    expect(batchCsv).toContain('"cotton, tote"');
    expect(batchCsv).toContain('ApplyKit local heuristic');
    expect(batchCsv).not.toContain('\r\n=2+2');
  });
});
