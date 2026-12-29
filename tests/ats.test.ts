import { describe, expect, it } from 'vitest';
import { analyzeAtsMatch } from '@/lib/ats';

describe('ATS keyword review', () => {
  it('reports matched and missing terms without network or AI', () => {
    const result = analyzeAtsMatch(
      'TypeScript React experience with accessible interfaces and testing.',
      'We are looking for a TypeScript React developer with testing experience.',
    );
    expect(result.score).toBeGreaterThan(0);
    expect(result.matchedTerms).toEqual(expect.arrayContaining(['typescript', 'react', 'testing']));
    expect(result.missingTerms).toContain('developer');
    expect(result.cvWordCount).toBeGreaterThan(0);
  });

  it('returns zero for empty or unrelated input', () => {
    expect(analyzeAtsMatch('', '').score).toBe(0);
    expect(analyzeAtsMatch('Cooking recipes', 'Database administration PostgreSQL').score).toBe(0);
  });
});
