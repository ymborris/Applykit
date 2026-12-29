const STOP_WORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'for', 'from', 'has', 'have', 'in', 'into', 'is', 'it',
  'of', 'on', 'or', 'our', 'that', 'the', 'their', 'this', 'to', 'we', 'will', 'with', 'you', 'your', 'about',
  'after', 'before', 'between', 'can', 'could', 'should', 'would', 'than', 'then', 'they', 'them', 'these', 'those',
]);

export type AtsMatch = {
  score: number;
  matchedTerms: string[];
  missingTerms: string[];
  cvWordCount: number;
  jobWordCount: number;
};

function words(value: string) {
  return value.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').match(/[a-z0-9]+/g) ?? [];
}

function terms(value: string) {
  return words(value).filter((word) => word.length > 2 && !STOP_WORDS.has(word));
}

/** A deterministic, explainable keyword-overlap heuristic. No network or AI is used. */
export function analyzeAtsMatch(cvText: string, jobText: string): AtsMatch {
  const cvWords = words(cvText);
  const jobWords = words(jobText);
  const cvTerms = new Set(terms(cvText));
  const jobCounts = new Map<string, number>();
  for (const term of terms(jobText)) jobCounts.set(term, (jobCounts.get(term) ?? 0) + 1);
  const orderedTerms = [...jobCounts.keys()].sort((a, b) => (jobCounts.get(b) ?? 0) - (jobCounts.get(a) ?? 0) || a.localeCompare(b));
  const matchedTerms = orderedTerms.filter((term) => cvTerms.has(term));
  const missingTerms = orderedTerms.filter((term) => !cvTerms.has(term));
  return {
    score: orderedTerms.length ? Math.round((matchedTerms.length / orderedTerms.length) * 100) : 0,
    matchedTerms,
    missingTerms,
    cvWordCount: cvWords.length,
    jobWordCount: jobWords.length,
  };
}
