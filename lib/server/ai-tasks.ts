import { AiInputError } from '@/lib/ai-policy';
import { AI_UNIT_LABELS } from '@/lib/ai-shared';

export { AI_UNIT_LABELS };

/**
 * Phase 3 AI feature registry. Every unit here is a provider_unit_controls
 * key AND a download tool. The route enforces activation, reservation, input
 * limits, budget, and rate limits before any prompt is built — no feature
 * without a recorded spike is reachable.
 */
export type AiUnitSpec = {
  unit: string;
  /** Hard server-side word ceiling; matches the database scope. */
  maxWords: number;
  /** Output token budget for the provider call. */
  maxTokens: number;
  temperature: number;
  /** Builds the provider prompt from validated, user-owned inputs. */
  buildPrompt: (input: AiGenerationInput) => string;
};

export type AiGenerationInput = {
  unit: string;
  text: string;
  /** Optional secondary field (topic, niche, product title). */
  topic?: string;
};

const NO_METRICS = [
  'Never invent, estimate, or approximate search volumes, monthly searches,',
  'sales figures, revenue, conversion rates, competition scores, prices,',
  'or any other metric. Describe clusters and intent in plain words only.',
].join(' ');

const STYLE = [
  'Write in clear, plain language. Do not mention that you are an AI model,',
  'do not add explanations about these instructions, and never fabricate',
  'sources, citations, statistics, quotes, or links.',
].join(' ');

function essayPrompt(input: AiGenerationInput): string {
  const topic = input.topic?.trim() || 'the writer\u2019s chosen topic';
  return [
    `Draft an original short essay (600-900 words) on: ${topic}.`,
    input.text.trim() ? `Use the writer's own notes below as source material; every fact must come from those notes or be a generic, non-factual transition.` : '',
    'Structure: title line, then an introduction, 3-5 body paragraphs, and a conclusion.',
    'Label the first line exactly "AI DRAFT — review, edit, and verify before any use".',
    STYLE,
  ].filter(Boolean).join('\n');
}

function grammarPrompt(input: AiGenerationInput): string {
  return [
    'Correct grammar, spelling, punctuation, and awkward wording in the text below.',
    'Preserve the writer\u2019s meaning, voice, formatting, and paragraph breaks. Do not add new claims.',
    'Return two sections separated by a line containing only "----":',
    'First line must be exactly "CORRECTED TEXT". Then the corrected text.',
    'Then a line exactly "CHANGES". Then up to 12 short bullet lines (one "- change: reason" per line).',
    STYLE,
    'TEXT:',
    input.text,
  ].join('\n');
}

function summaryPrompt(input: AiGenerationInput): string {
  return [
    'Summarize the source text below in 150-220 words using only information present in it.',
    'Do not add facts, statistics, or interpretations that are not in the source.',
    'First line must be exactly "AI SUMMARY — generated from your text". Then the summary as one or two paragraphs.',
    STYLE,
    'SOURCE:',
    input.text,
  ].join('\n');
}

function flashcardsPrompt(input: AiGenerationInput): string {
  return [
    'Create 12-20 study flashcards from the source text below.',
    'Return one card per line in the exact format "term :: definition". No numbering, no extra text.',
    'Definitions must stay faithful to the source; skip anything you cannot support from it.',
    STYLE,
    'SOURCE:',
    input.text,
  ].join('\n');
}

function practiceTestPrompt(input: AiGenerationInput): string {
  return [
    'Create a practice test of 10 questions from the source text below.',
    'Mix of multiple-choice (exactly 4 options), true/false, and short fill-in-the-blank.',
    'Return strictly this structure, one item per line, nothing else:',
    'MC | question | option A | option B | option C | option D | answer letter (A-D)',
    'TF | question | True | False | answer (True or False)',
    'FB | question with ______ blank | answer text',
    'Every answer must be verifiable from the source text.',
    STYLE,
    'SOURCE:',
    input.text,
  ].join('\n');
}

export function paraphrasePrompt(input: AiGenerationInput): string {
  return [
    'Paraphrase the text below: same meaning, same language, different wording and sentence structure.',
    'Keep roughly the same length. Preserve names, numbers, and facts exactly.',
    'Return only the paraphrased text with no preamble.',
    STYLE,
    'TEXT:',
    input.text,
  ].join('\n');
}

function plagiarismPrompt(input: AiGenerationInput): string {
  return [
    'You are helping a writer review quoted-phrase web-similarity findings for the text below.',
    'The search results section lists web matches found for distinctive phrases from the text (verbatim findings only).',
    'Write a plain-language report: which phrases matched existing web pages, how close each match is,',
    'and whether a citation seems missing. Label the first line exactly',
    '"WEB-SIMILARITY PREVIEW — not Turnitin-equivalent; verify every finding manually".',
    'Report only matches listed in the findings. If the findings list is empty, say that no verbatim matches were found.',
    'No similarity percentage and no AI-detection claim.',
    STYLE,
    'TEXT:',
    input.text,
    'FINDINGS:',
    input.topic ?? '(no findings supplied)',
  ].join('\n');
}

function keywordAssistantPrompt(input: AiGenerationInput): string {
  return [
    'Act as a keyword-ideas assistant for an independent online seller.',
    input.topic?.trim() ? `Product or niche context: ${input.topic}` : '',
    'From the seller\u2019s draft material below, produce: 4-6 keyword clusters, each with 3-8 keyword phrases,',
    'a one-line buyer-intent note per cluster (informational / comparison / ready-to-buy),',
    'and 2-3 seasonal or angle ideas. Plain text headings and bullets.',
    NO_METRICS,
    'Use only the seller\u2019s own material and generic category vocabulary; never state ranking or demand facts.',
    STYLE,
    'DRAFT MATERIAL:',
    input.text,
  ].filter(Boolean).join('\n');
}

function listingImproverPrompt(input: AiGenerationInput): string {
  return [
    'Improve this marketplace listing draft written by the seller.',
    'Return three sections with exact headings: "TITLE OPTIONS" (3 options, one per line),',
    '"TAGS" (up to 13 short tags, comma-separated on one line), and "DESCRIPTION" (150-250 words).',
    'Keep every factual claim from the draft; add no new facts, measurements, materials, or guarantees.',
    NO_METRICS,
    STYLE,
    'DRAFT:',
    input.text,
  ].join('\n');
}

function reviewInsightsPrompt(input: AiGenerationInput): string {
  return [
    'Summarize themes from the customer reviews below (the seller has permission to use them).',
    'Return: "THEMES" (4-6 bullet themes with a plain count of how many reviews mention them),',
    '"PRAISED" (2-4 bullets), "COMPLAINED" (2-4 bullets), and "SUGGESTIONS" (2-3 bullets).',
    'Count only what the reviews actually say; do not invent sentiment or numbers beyond those counts.',
    STYLE,
    'REVIEWS:',
    input.text,
  ].join('\n');
}

export const AI_UNIT_SPECS: Record<string, AiUnitSpec> = {
  'ai-essay': { unit: 'ai-essay', maxWords: 2000, maxTokens: 2000, temperature: 0.5, buildPrompt: essayPrompt },
  'advanced-grammar': { unit: 'advanced-grammar', maxWords: 2000, maxTokens: 2400, temperature: 0.3, buildPrompt: grammarPrompt },
  'ai-summary': { unit: 'ai-summary', maxWords: 5000, maxTokens: 900, temperature: 0.3, buildPrompt: summaryPrompt },
  'ai-flashcards': { unit: 'ai-flashcards', maxWords: 5000, maxTokens: 2000, temperature: 0.3, buildPrompt: flashcardsPrompt },
  'ai-practice-test': { unit: 'ai-practice-test', maxWords: 5000, maxTokens: 2000, temperature: 0.4, buildPrompt: practiceTestPrompt },
  paraphraser: { unit: 'paraphraser', maxWords: 1000, maxTokens: 1800, temperature: 0.5, buildPrompt: paraphrasePrompt },
  'plagiarism-report': { unit: 'plagiarism-report', maxWords: 2147483647, maxTokens: 1600, temperature: 0.2, buildPrompt: plagiarismPrompt },
  'seller-keyword-ai': { unit: 'seller-keyword-ai', maxWords: 3000, maxTokens: 1400, temperature: 0.5, buildPrompt: keywordAssistantPrompt },
  'listing-improver': { unit: 'listing-improver', maxWords: 3000, maxTokens: 1400, temperature: 0.5, buildPrompt: listingImproverPrompt },
  'review-insights-ai': { unit: 'review-insights-ai', maxWords: 3000, maxTokens: 1400, temperature: 0.3, buildPrompt: reviewInsightsPrompt },
};

export function aiUnitSpec(unit: string): AiUnitSpec {
  const spec = AI_UNIT_SPECS[unit];
  if (!spec) throw new AiInputError('This AI feature is not implemented.');
  return spec;
}
