export const PROVIDER_UNIT_KEYS = [
  'plagiarism-report',
  'ai-essay',
  'advanced-grammar',
  'ai-summary',
  'ai-flashcards',
  'ai-practice-test',
  'paraphraser',
  'seller-keyword-ai',
  'listing-improver',
  'review-insights-ai',
  'translate-pdf',
  'translate_block',
] as const;

export type ProviderUnitKey = typeof PROVIDER_UNIT_KEYS[number];

export type ProviderUnitConfig = {
  unit: ProviderUnitKey;
  status: 'locked' | 'active' | 'inactive';
  spike_status: 'pending' | 'passed' | 'failed';
  measured_cost_usd: number | string | null;
  credit_cost: number | null;
  monthly_budget_usd?: number | string | null;
  evidence?: Record<string, unknown> | null;
};

export type ProviderUnitLimit = {
  unit: ProviderUnitKey;
  label: string;
  maxWords: number;
  blockWords: number;
};

/** Policy limits are validated again by the database reservation. */
export const PROVIDER_UNIT_LIMITS: Record<ProviderUnitKey, ProviderUnitLimit> = {
  'plagiarism-report': { unit: 'plagiarism-report', label: 'Full plagiarism report', maxWords: 2_147_483_647, blockWords: 3000 },
  'ai-essay': { unit: 'ai-essay', label: 'AI Essay Writer', maxWords: 2000, blockWords: 2000 },
  'advanced-grammar': { unit: 'advanced-grammar', label: 'Advanced Grammar', maxWords: 2000, blockWords: 2000 },
  'ai-summary': { unit: 'ai-summary', label: 'AI Summary', maxWords: 5000, blockWords: 5000 },
  'ai-flashcards': { unit: 'ai-flashcards', label: 'AI Flashcards', maxWords: 5000, blockWords: 5000 },
  'ai-practice-test': { unit: 'ai-practice-test', label: 'AI Practice Test', maxWords: 5000, blockWords: 5000 },
  paraphraser: { unit: 'paraphraser', label: 'Paraphraser', maxWords: 1000, blockWords: 1000 },
  'seller-keyword-ai': { unit: 'seller-keyword-ai', label: 'Keyword research assistant', maxWords: 3000, blockWords: 3000 },
  'listing-improver': { unit: 'listing-improver', label: 'Listing improver', maxWords: 3000, blockWords: 3000 },
  'review-insights-ai': { unit: 'review-insights-ai', label: 'Review insights AI summary', maxWords: 3000, blockWords: 3000 },
  'translate-pdf': { unit: 'translate-pdf', label: 'Translate PDF (legacy)', maxWords: 2_147_483_647, blockWords: 10 },
  translate_block: { unit: 'translate_block', label: 'Translate & Text', maxWords: 100_000, blockWords: 10_000 },
};

export function isProviderUnitKey(value: string): value is ProviderUnitKey {
  return (PROVIDER_UNIT_KEYS as readonly string[]).includes(value);
}

export function validateProviderInput(unit: ProviderUnitKey, words: number): number {
  const limit = PROVIDER_UNIT_LIMITS[unit];
  const unitLabel = unit === 'translate_block' ? 'Unicode characters' : unit === 'translate-pdf' ? 'pages' : 'words';
  if (!Number.isSafeInteger(words) || words < 1 || words > limit.maxWords) {
    throw new Error(`Choose between 1 and ${limit.maxWords.toLocaleString('en-US')} ${unitLabel} for ${limit.label}.`);
  }
  return words;
}

/**
 * Convert a measured provider cost into the only permitted launch tariff.
 * Null means that the unit must remain locked/inactive. Translate PDF never
 * goes below two credits, even when its measured cost would otherwise allow one.
 */
export function marginCreditCost(unit: ProviderUnitKey, measuredCost: number | null): 1 | 2 | 3 | null {
  if (measuredCost === null || !Number.isFinite(measuredCost) || measuredCost < 0 || measuredCost > 0.75) return null;
  // The retired page-based Translate PDF keeps its legacy tariff for old
  // reservations. The addendum's translate_block uses the ordinary margin gate.
  if (unit === 'translate-pdf') return 2;
  return measuredCost <= 0.35 ? 1 : 2;
}

/** Fail closed unless the persisted spike and tariff agree with the margin rule. */
export function providerUnitDecision(config: ProviderUnitConfig | null): {
  status: 'locked' | 'active' | 'inactive';
  creditCost: 1 | 2 | 3 | null;
  reason: string;
} {
  if (!config) return { status: 'locked', creditCost: null, reason: 'No measured provider-cost spike has been recorded.' };
  if (config.status === 'inactive' || config.spike_status === 'failed') {
    return { status: 'inactive', creditCost: null, reason: 'This provider unit is inactive.' };
  }
  if (config.status !== 'active' || config.spike_status !== 'passed') {
    return { status: 'locked', creditCost: null, reason: 'This provider unit is locked until its spike passes.' };
  }
  const measured = config.measured_cost_usd === null ? null : Number(config.measured_cost_usd);
  if (measured === null || !Number.isFinite(measured) || measured < 0 || measured > 0.75) {
    return { status: 'inactive', creditCost: null, reason: 'Measured provider cost is missing or above the inactive threshold.' };
  }
  const budget = config.monthly_budget_usd === null || config.monthly_budget_usd === undefined
    ? null : Number(config.monthly_budget_usd);
  if (budget === null || !Number.isFinite(budget) || budget <= 0) {
    return { status: 'inactive', creditCost: null, reason: 'A positive monthly provider budget is required.' };
  }
  if (config.evidence?.cost_spike_passed !== true && config.evidence?.cost_spike_passed !== 'true') {
    return { status: 'inactive', creditCost: null, reason: 'Measured-cost spike evidence is missing.' };
  }
  if ((config.unit === 'translate-pdf' || config.unit === 'translate_block')
    && config.evidence?.layout_sample_reviewed !== true
    && config.evidence?.layout_sample_reviewed !== 'true') {
    return { status: 'inactive', creditCost: null, reason: 'Translate layout sample review is missing.' };
  }
  const allowed = marginCreditCost(config.unit, measured);
  if (allowed === null || config.credit_cost !== allowed) {
    return { status: 'inactive', creditCost: null, reason: 'The configured credit tariff does not match the measured-cost margin gate.' };
  }
  return { status: 'active', creditCost: allowed, reason: 'Measured-cost spike passed.' };
}
