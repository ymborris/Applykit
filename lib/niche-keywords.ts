import { analyzeAtsMatch } from '@/lib/ats';

const keywordStopWords = new Set(['a', 'an', 'and', 'for', 'from', 'with', 'your', 'the', 'this', 'that', 'into', 'are', 'is', 'of', 'on', 'in']);

function normalize(value: string) {
  return value.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').trim();
}

function keywordTerms(value: string) {
  return (normalize(value).match(/[a-z0-9]+/g) ?? []).filter((term) => term.length > 2 && !keywordStopWords.has(term));
}

function cleanKeyword(value: string) {
  return value.trim().replace(/\s+/g, ' ');
}

export class KeywordInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'KeywordInputError';
  }
}

export type KeywordIntentLabel = 'Informational' | 'Commercial' | 'Transactional' | 'Navigational' | 'Unclear';
export type KeywordIntentHint = { label: KeywordIntentLabel; basis: string };
export type KeywordIdeaCategory = 'Related' | 'Long-tail' | 'Question' | 'Comparison';

export type SellerKeywordIdea = {
  keyword: string;
  category: KeywordIdeaCategory;
  intentHint: KeywordIntentLabel;
  intentBasis: string;
  source: 'ApplyKit editorial template';
};

export type SellerKeywordBatchRow = {
  keyword: string;
  intentHint: KeywordIntentLabel;
  intentBasis: string;
  wordCount: number;
  themeCoverage: number | null;
  matchedTerms: string[];
  missingTerms: string[];
  source: 'ApplyKit local heuristic';
};

export type SellerKeywordAnalysis = ReturnType<typeof analyzeAtsMatch> & {
  repeatedTerms: string[];
  intent: string;
  themeCount: number;
};

/** Deterministic draft/theme coverage. No scraping, volumes, CPC, or competitor counts. */
export function analyzeSellerKeywords(listingDraft: string, themeText: string, competitorText = ''): SellerKeywordAnalysis {
  const match = analyzeAtsMatch(listingDraft, `${themeText} ${competitorText}`);
  const counts = new Map<string, number>();
  for (const term of keywordTerms(listingDraft)) counts.set(term, (counts.get(term) ?? 0) + 1);
  const repeatedTerms = [...counts.entries()].filter(([, count]) => count > 1).map(([term]) => term).sort();
  const intent = !listingDraft.trim()
    ? 'Add a listing draft to begin.'
    : listingDraft.trim().split(/\s+/).length < 20
      ? 'Add more specific product details.'
      : match.missingTerms.length
        ? 'Add missing theme terms naturally, without keyword stuffing.'
        : repeatedTerms.length > 3
          ? 'Reduce repeated terms and improve clarity.'
          : 'The draft has clear theme coverage for manual review.';
  return { ...match, repeatedTerms, intent, themeCount: match.matchedTerms.length + match.missingTerms.length };
}

/**
 * Classify wording only. This is deliberately not a claim about search intent,
 * which requires query-level data and a reviewed SERP.
 */
export function classifyKeywordIntent(keyword: string): KeywordIntentHint {
  const value = normalize(keyword);
  const has = (pattern: RegExp) => pattern.test(value);
  if (has(/\b(login|sign in|official website|my account|track order)\b/)) {
    return { label: 'Navigational', basis: 'Wording heuristic: account, login, or tracking language; verify with a SERP.' };
  }
  if (has(/\b(how to|what is|guide|tutorial|tips|ideas|meaning|difference)\b/)) {
    return { label: 'Informational', basis: 'Wording heuristic: question or guidance language; verify with a SERP.' };
  }
  if (has(/\b(buy|shop|order|for sale|discount|coupon|sale|price|pricing|cost)\b/)) {
    return { label: 'Transactional', basis: 'Wording heuristic: purchase or pricing language; verify with a SERP.' };
  }
  if (has(/\b(best|review|vs|versus|compare|comparison|alternative|top)\b/)) {
    return { label: 'Commercial', basis: 'Wording heuristic: comparison or evaluation language; verify with a SERP.' };
  }
  if (has(/\b(what|why|when|where|which)\b/)) {
    return { label: 'Informational', basis: 'Wording heuristic: question language; verify with a SERP.' };
  }
  return { label: 'Unclear', basis: 'Wording heuristic: no reliable signal; this is not a search-intent classification.' };
}

type IdeaCandidate = { keyword: string; category: KeywordIdeaCategory };

/**
 * Generate deterministic editorial writing prompts from a seed and user themes.
 * These are not autocomplete suggestions, search volumes, or ranking claims.
 */
export function generateSellerKeywordIdeas(seed: string, themeText = ''): SellerKeywordIdea[] {
  const base = cleanKeyword(seed);
  if (!base) throw new KeywordInputError('Enter a seed keyword before generating ideas.');
  if (base.length > 80) throw new KeywordInputError('Keep the seed keyword to 80 characters or fewer.');

  const themeTerms = [...new Set(keywordTerms(themeText))].slice(0, 8);
  const candidates: IdeaCandidate[] = [
    { keyword: `${base} ideas`, category: 'Related' },
    { keyword: `${base} for beginners`, category: 'Long-tail' },
    { keyword: `how to choose ${base}`, category: 'Question' },
    { keyword: `best ${base}`, category: 'Comparison' },
    ...themeTerms.map((term): IdeaCandidate => ({ keyword: `${base} ${term}`, category: 'Related' })),
    { keyword: `${base} guide`, category: 'Long-tail' },
    { keyword: `custom ${base}`, category: 'Related' },
    { keyword: `handmade ${base}`, category: 'Related' },
    { keyword: `what is ${base}`, category: 'Question' },
    { keyword: `how to make ${base}`, category: 'Question' },
    { keyword: `${base} vs alternatives`, category: 'Comparison' },
    { keyword: `${base} review`, category: 'Comparison' },
    { keyword: `buy ${base}`, category: 'Long-tail' },
  ];

  const seen = new Set<string>();
  const ideas: SellerKeywordIdea[] = [];
  for (const candidate of candidates) {
    const keyword = cleanKeyword(candidate.keyword);
    const key = normalize(keyword);
    if (!keyword || keyword.length > 120 || seen.has(key)) continue;
    seen.add(key);
    const hint = classifyKeywordIntent(keyword);
    ideas.push({ keyword, category: candidate.category, intentHint: hint.label, intentBasis: hint.basis, source: 'ApplyKit editorial template' });
    if (ideas.length === 20) break;
  }
  return ideas;
}

/**
 * Parse one keyword per line, a comma-separated list, or CSV with keyword in
 * the first column. Other CSV columns are intentionally not imported as metrics.
 */
export function parseKeywordList(input: string): string[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;

  for (let index = 0; index < input.length; index += 1) {
    const character = input[index];
    if (character === '"') {
      if (quoted && input[index + 1] === '"') { field += '"'; index += 1; }
      else quoted = !quoted;
    } else if (character === ',' && !quoted) {
      row.push(field); field = '';
    } else if ((character === '\n' || character === '\r') && !quoted) {
      if (character === '\r' && input[index + 1] === '\n') index += 1;
      row.push(field); field = '';
      if (row.some((cell) => cell.trim())) rows.push(row);
      row = [];
    } else field += character;
  }
  if (quoted) throw new KeywordInputError('Close the quoted keyword before analyzing the list.');
  row.push(field);
  if (row.some((cell) => cell.trim())) rows.push(row);
  if (!rows.length) throw new KeywordInputError('Paste at least one keyword to analyze.');

  const firstHeader = normalize(rows[0][0] ?? '').replace(/\s+/g, ' ');
  const hasHeader = firstHeader === 'keyword' || firstHeader === 'keywords';
  const dataRows = hasHeader ? rows.slice(1) : rows;
  const cells = !hasHeader && dataRows.length === 1 && dataRows[0].length > 1
    ? dataRows[0]
    : dataRows.map((columns) => columns[0] ?? '');
  const keywords: string[] = [];
  const seen = new Set<string>();
  for (const cell of cells) {
    const keyword = cleanKeyword(cell);
    if (!keyword) continue;
    if (keyword.length > 120) throw new KeywordInputError('Each keyword must be 120 characters or fewer.');
    const key = normalize(keyword);
    if (seen.has(key)) continue;
    seen.add(key);
    keywords.push(keyword);
  }
  if (!keywords.length) throw new KeywordInputError('Paste at least one keyword to analyze.');
  if (keywords.length > 100) throw new KeywordInputError('Analyze up to 100 keywords at a time.');
  return keywords;
}

/** Analyze a user-supplied list without fetching or inventing market metrics. */
export function analyzeKeywordBatch(keywords: string[], themeText = ''): SellerKeywordBatchRow[] {
  const hasThemes = Boolean(themeText.trim());
  return keywords.map((keyword) => {
    const hint = classifyKeywordIntent(keyword);
    const coverage = hasThemes ? analyzeSellerKeywords(keyword, themeText) : null;
    return {
      keyword,
      intentHint: hint.label,
      intentBasis: hint.basis,
      wordCount: keyword.trim().split(/\s+/).filter(Boolean).length,
      themeCoverage: coverage?.score ?? null,
      matchedTerms: coverage?.matchedTerms ?? [],
      missingTerms: coverage?.missingTerms ?? [],
      source: 'ApplyKit local heuristic',
    };
  });
}

function csvCell(value: string | number | null) {
  let text = value === null ? '' : String(value);
  // Prevent spreadsheet formula execution when a user pastes a keyword.
  if (/^[=+\-@]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function makeCsv(headers: string[], rows: Array<Array<string | number | null>>) {
  return `\uFEFF${[headers, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`;
}

export function sellerKeywordIdeasToCsv(ideas: SellerKeywordIdea[]) {
  return makeCsv(
    ['keyword', 'category', 'intent_hint', 'intent_basis', 'source'],
    ideas.map((idea) => [idea.keyword, idea.category, idea.intentHint, idea.intentBasis, idea.source]),
  );
}

export function sellerKeywordBatchToCsv(rows: SellerKeywordBatchRow[]) {
  return makeCsv(
    ['keyword', 'intent_hint', 'intent_basis', 'word_count', 'theme_coverage', 'matched_terms', 'missing_terms', 'source'],
    rows.map((row) => [
      row.keyword, row.intentHint, row.intentBasis, row.wordCount, row.themeCoverage,
      row.matchedTerms.join('; '), row.missingTerms.join('; '), row.source,
    ]),
  );
}
