import { getPricingProduct } from '@/src/lib/pricing';

export type PassType = 'job-search-pass' | 'seller-pro' | 'pdf-image-plus' | 'student-pass' | 'general-pass';
export type PaidTool =
  | 'passport-full'
  | 'ai-background-full'
  | 'ai-background-batch'
  | 'pdf-ocr-docx'
  | 'niche-report'
  | 'seller-pack'
  | 'brand-kit-expanded'
  | 'cv-export'
  | 'cover-letter-export'
  | 'application-bundle-export'
  | 'seller-keyword-report'
  | 'flashcard-pdf'
  | 'pdf-edit'
  | 'edit_pdf'
  | 'translate-pdf'
  | 'translate_block'
  | 'plagiarism-report'
  | 'ai-essay'
  | 'advanced-grammar'
  | 'ai-summary'
  | 'ai-flashcards'
  | 'ai-practice-test'
  | 'paraphraser'
  | 'seller-keyword-ai'
  | 'listing-improver'
  | 'review-insights-ai';

export type PaidOutput = {
  tool: PaidTool;
  label: string;
  description: string;
  unitLabel: string;
  pricingMode: 'per_unit' | 'per_pack' | 'per_page_block' | 'per_character_block';
  creditCost: number;
  pageBlockSize?: number;
  maxPageCount?: number;
  /** Words and Unicode characters use the same server-side block reservation path. */
  inputKind?: 'pages' | 'words' | 'characters';
  /** null means no product-specific cap; the database integer limit still applies. */
  maxUnitCount: number | null;
  /** Implemented but additionally gated by a measured provider spike. */
  activationRequired?: boolean;
  allowedPasses: PassType[];
  requiresSpec?: boolean;
  available: boolean;
};

export const DATABASE_INTEGER_MAX = 2_147_483_647;

/**
 * Tools with a real implemented workflow that an owner may use without a
 * product/provider charge. The provider activation gate still applies to
 * owners; owner access never simulates an output the platform cannot produce.
 */
export const OWNER_ACCESS_TOOLS = [
  'passport-full',
  'pdf-ocr-docx',
  'niche-report',
  'seller-pack',
  'brand-kit-expanded',
  'cv-export',
  'cover-letter-export',
  'application-bundle-export',
  'seller-keyword-report',
  'flashcard-pdf',
  'pdf-edit',
  'edit_pdf',
  'translate_block',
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
] as const;

export function isOwnerAccessTool(tool: string): boolean {
  return (OWNER_ACCESS_TOOLS as readonly string[]).includes(tool);
}

/**
 * Public pricing policy and server-side download policy share these definitions.
 * Available=false is reserved for outputs that do not exist yet. Implemented
 * provider outputs use activationRequired as an additional fail-closed gate.
 * No AI subject-removal capability or unconfirmed pass scope is implied.
 */
export const PAID_OUTPUTS: readonly PaidOutput[] = [
  { tool: 'passport-full', label: 'Passport full download pack', description: 'Reviewed digital output, a verified-size print sheet, and a manifest.', unitLabel: 'pack', pricingMode: 'per_pack', creditCost: 1, maxUnitCount: 1, allowedPasses: ['job-search-pass', 'general-pass'], requiresSpec: true, available: true },
  { tool: 'ai-background-full', label: 'AI background-removal full-resolution image', description: 'Not implemented: no licensed AI subject-removal model is connected.', unitLabel: 'image', pricingMode: 'per_unit', creditCost: 1, maxUnitCount: 1, allowedPasses: ['job-search-pass', 'general-pass'], available: false },
  { tool: 'ai-background-batch', label: 'Future AI batch background removal', description: 'Not implemented. The future price is one credit per image with the total shown before running; Seller Pro or General Pass may cover it when active.', unitLabel: 'image', pricingMode: 'per_unit', creditCost: 1, maxUnitCount: null, allowedPasses: ['seller-pro', 'general-pass'], available: false },
  { tool: 'pdf-ocr-docx', label: 'OCR reviewed DOCX', description: 'Proofread OCR text in DOCX, including explicitly reviewed visual reproduction; priced upfront by 10-page blocks.', unitLabel: 'document', pricingMode: 'per_page_block', creditCost: 1, pageBlockSize: 10, maxPageCount: DATABASE_INTEGER_MAX, maxUnitCount: 1, allowedPasses: ['job-search-pass', 'student-pass', 'general-pass'], available: true },
  { tool: 'niche-report', label: 'Niche Finder Launch Report set', description: 'Unlock three database-backed curated Launch Reports with planners, calculator, comparison, and PDF export; one credit, Seller Pro, or General Pass, with idempotent retries.', unitLabel: 'search/report set', pricingMode: 'per_pack', creditCost: 1, maxUnitCount: 1, allowedPasses: ['seller-pro', 'general-pass'], available: true },
  { tool: 'seller-pack', label: 'Seller Studio pack', description: 'Listing images or a user-owned mockup, up to 20 output images per pack.', unitLabel: 'pack up to 20 images', pricingMode: 'per_pack', creditCost: 1, maxUnitCount: 20, allowedPasses: ['seller-pro', 'general-pass'], available: true },
  { tool: 'brand-kit-expanded', label: 'Expanded Brand Kit', description: 'Banners, listing/social templates, and a guidelines PDF in addition to the free basic kit.', unitLabel: 'pack', pricingMode: 'per_pack', creditCost: 1, maxUnitCount: 1, allowedPasses: ['seller-pro', 'general-pass'], available: true },
  { tool: 'cv-export', label: 'CV download', description: 'Full readable preview is free. Each CV download costs exactly 1 credit unless an active in-scope Job-Search or General Pass covers it.', unitLabel: 'document', pricingMode: 'per_pack', creditCost: 1, maxUnitCount: 1, allowedPasses: ['job-search-pass', 'general-pass'], available: true },
  { tool: 'cover-letter-export', label: 'Cover letter download', description: 'Full readable preview is free. Each cover-letter download costs a separate 1 credit unless an active in-scope Job-Search or General Pass covers it.', unitLabel: 'document', pricingMode: 'per_pack', creditCost: 1, maxUnitCount: 1, allowedPasses: ['job-search-pass', 'general-pass'], available: true },
  { tool: 'application-bundle-export', label: 'CV + cover-letter ZIP', description: 'A ZIP containing only the paid CV and cover-letter PDFs. Without a Pass it costs 2 credits total (1 per document); an active Job-Search or General Pass covers both for 0 extra credits.', unitLabel: 'two-document pack', pricingMode: 'per_pack', creditCost: 2, maxUnitCount: 1, allowedPasses: ['job-search-pass', 'general-pass'], available: true },
  { tool: 'seller-keyword-report', label: 'Seller Keyword report PDF', description: 'A one-credit PDF report for one user-pasted listing and keyword analysis. Seller Pro or General Pass may cover it.', unitLabel: 'listing report', pricingMode: 'per_pack', creditCost: 1, maxUnitCount: 1, allowedPasses: ['seller-pro', 'general-pass'], available: true },
  { tool: 'flashcard-pdf', label: 'Printable flashcard deck PDF', description: 'Browser-local printable deck export, one credit per deck. Student and General Passes cover it.', unitLabel: 'deck', pricingMode: 'per_pack', creditCost: 1, maxUnitCount: 1, allowedPasses: ['student-pass', 'general-pass'], available: true },
  { tool: 'pdf-edit', label: 'Edited text-based PDF (legacy)', description: 'Legacy alias for the browser-local text editor. New Find & Replace and Edit PDF downloads use edit_pdf.', unitLabel: 'document', pricingMode: 'per_page_block', creditCost: 1, pageBlockSize: 50, maxPageCount: 50, maxUnitCount: 1, inputKind: 'pages', allowedPasses: ['job-search-pass', 'student-pass', 'general-pass'], available: true },
  { tool: 'edit_pdf', label: 'Edit PDF / Find & Replace PDF', description: 'Browser-local text editing or text-only Find & Replace for text-based PDFs, one credit per document up to 50 pages. Image-only PDFs are blocked without charge and directed to OCR.', unitLabel: 'document', pricingMode: 'per_page_block', creditCost: 1, pageBlockSize: 50, maxPageCount: 50, maxUnitCount: 1, inputKind: 'pages', allowedPasses: ['job-search-pass', 'student-pass', 'general-pass'], available: true },
  { tool: 'translate-pdf', label: 'Translated PDF (legacy)', description: 'Retired standalone page-based workflow. Use translate_block in the unified Translate & Text hub; this legacy unit is not offered for new reservations.', unitLabel: 'document', pricingMode: 'per_page_block', creditCost: 2, pageBlockSize: 10, maxPageCount: DATABASE_INTEGER_MAX, maxUnitCount: 1, inputKind: 'pages', activationRequired: true, allowedPasses: [], available: false },
  { tool: 'translate_block', label: 'Translate & Text block', description: '1–2 credits per 10,000 Unicode source characters (minimum one paid block), using the approved measured-provider tariff and margin gate. Pass caps are counted in blocks.', unitLabel: '10,000-character block', pricingMode: 'per_character_block', creditCost: 1, pageBlockSize: 10_000, maxPageCount: 100_000, maxUnitCount: 1, inputKind: 'characters', activationRequired: true, allowedPasses: ['job-search-pass', 'student-pass', 'general-pass'], available: true },
  { tool: 'plagiarism-report', label: 'Full web-similarity report', description: 'AI-reviewed verbatim web-match findings for your text, clearly labelled as not Turnitin-equivalent. No similarity percentage and no AI-detector claim.', unitLabel: 'word block', pricingMode: 'per_page_block', creditCost: 1, pageBlockSize: 3000, maxPageCount: DATABASE_INTEGER_MAX, maxUnitCount: 1, inputKind: 'words', activationRequired: true, allowedPasses: ['student-pass', 'general-pass'], available: true },
  { tool: 'ai-essay', label: 'AI Essay Writer', description: 'A labelled AI draft from your own topic and notes. Account-gated, exact-input cached, capped by the monthly AI budget; the free template outline covers fallbacks.', unitLabel: 'essay', pricingMode: 'per_page_block', creditCost: 1, pageBlockSize: 2000, maxPageCount: 2000, maxUnitCount: 1, inputKind: 'words', activationRequired: true, allowedPasses: ['student-pass', 'general-pass'], available: true },
  { tool: 'advanced-grammar', label: 'Advanced Grammar rewrite', description: 'A full AI grammar and wording rewrite that preserves your meaning and voice. One credit, a Pass, or the free heuristic checker when the AI budget is spent.', unitLabel: 'document', pricingMode: 'per_page_block', creditCost: 1, pageBlockSize: 2000, maxPageCount: 2000, maxUnitCount: 1, inputKind: 'words', activationRequired: true, allowedPasses: ['job-search-pass', 'student-pass', 'general-pass'], available: true },
  { tool: 'ai-summary', label: 'AI Summary of document', description: 'An AI-written 150-220 word summary of sources up to 5,000 words, using only information present in your text.', unitLabel: 'document', pricingMode: 'per_page_block', creditCost: 1, pageBlockSize: 5000, maxPageCount: 5000, maxUnitCount: 1, inputKind: 'words', activationRequired: true, allowedPasses: ['student-pass', 'general-pass'], available: true },
  { tool: 'ai-flashcards', label: 'AI Flashcards from long source', description: 'AI term/definition cards from sources up to 5,000 words. Deterministic decks remain free; the free version covers budget fallbacks.', unitLabel: 'deck', pricingMode: 'per_page_block', creditCost: 1, pageBlockSize: 5000, maxPageCount: 5000, maxUnitCount: 1, inputKind: 'words', activationRequired: true, allowedPasses: ['student-pass', 'general-pass'], available: true },
  { tool: 'ai-practice-test', label: 'AI Practice Test from long source', description: 'AI multiple-choice, true/false, and fill-blank questions from sources up to 5,000 words. Deterministic practice tests remain free.', unitLabel: 'test', pricingMode: 'per_page_block', creditCost: 1, pageBlockSize: 5000, maxPageCount: 5000, maxUnitCount: 1, inputKind: 'words', activationRequired: true, allowedPasses: ['student-pass', 'general-pass'], available: true },
  { tool: 'paraphraser', label: 'Paraphraser', description: 'AI paraphrase of your own text up to 1,000 words. A free 125-word preview is available to signed-in accounts (5 per hour).', unitLabel: 'document', pricingMode: 'per_page_block', creditCost: 1, pageBlockSize: 1000, maxPageCount: 1000, maxUnitCount: 1, inputKind: 'words', activationRequired: true, allowedPasses: ['student-pass', 'general-pass'], available: true },
  { tool: 'seller-keyword-ai', label: 'Keyword research assistant', description: 'AI keyword clusters and buyer-intent notes from your own niche and drafts. Never shows search volumes or sales figures because none are measured.', unitLabel: 'assist', pricingMode: 'per_pack', creditCost: 1, maxUnitCount: 1, activationRequired: true, allowedPasses: ['seller-pro', 'general-pass'], available: true },
  { tool: 'listing-improver', label: 'Listing improver', description: 'AI title options, tags, and a description rewritten from your pasted draft; adds no facts that are not in the draft.', unitLabel: 'assist', pricingMode: 'per_pack', creditCost: 1, maxUnitCount: 1, activationRequired: true, allowedPasses: ['seller-pro', 'general-pass'], available: true },
  { tool: 'review-insights-ai', label: 'Review insights AI summary', description: 'AI themes, praise, complaints, and suggestions from reviews you have permission to use; counts reflect only what the reviews say.', unitLabel: 'assist', pricingMode: 'per_pack', creditCost: 1, maxUnitCount: 1, activationRequired: true, allowedPasses: ['seller-pro', 'general-pass'], available: true },
];

/** Fair-use pass caps; exceeding a cap falls back to ordinary credits. */
export const JOB_SEARCH_PASS_LIMITS = {
  individual_ai_background_images: 50,
  advanced_grammar_documents: 10,
  translate_blocks: 6,
} as const;

export const STUDENT_PASS_LIMITS = {
  plagiarism_reports: 15,
  essays: 15,
  paraphrase_documents: 15,
  advanced_grammar_documents: 30,
  summary_flashcard_test_generations: 30,
  translate_blocks: 10,
} as const;

export const GENERAL_PASS_LIMITS = {
  plagiarism_reports: 20,
  essays: 20,
  translate_blocks: 20,
  ai_generations_combined: 50,
  advanced_grammar_documents: 50,
  individual_ai_background_images: 100,
  batch_ai_background_images: 20,
  niche_searches: 30,
} as const;

/** Backwards-compatible name for the Student cap configuration. */
export const STUDENT_PASS_FUTURE_LIMITS = STUDENT_PASS_LIMITS;

/** Amendment 5 routes confirmed by the founder. These never call paid export authorization. */
export const FREE_CORE_ROUTES: readonly string[] = [
  '/image-to-pdf',
  '/pdf/merge', '/pdf/split', '/pdf/compress', '/pdf/rotate', '/pdf/organize',
  '/pdf/watermark', '/pdf/page-numbers', '/pdf/redact', '/pdf/protect', '/pdf/sign',
  '/pdf/images', '/pdf/text', '/pdf/word',
  '/word-to-pdf', '/image-to-word', '/word-to-image',
  '/image/converter', '/image/crop', '/image/rotate', '/image/batch',
  '/application-tracker', '/ats-checker', '/students',
  '/translate', '/translate/text', '/translate/document', '/translate/image',
  '/tools/find-replace', '/pdf/edit',
];

/** Zero-price sandbox counterparts for exactly the six sellable products. */
export const SANDBOX_SKU_BY_CODE: Readonly<Record<string, string>> = {
  credits_single: 'sandbox_photo_credit',
  credits_starter: 'sandbox_credits_starter',
  credits_creator: 'sandbox_credits_creator',
  job_search_pass_30d: 'sandbox_job_search_pass',
  student_pass_90d: 'sandbox_student_pass_90d',
  all_access_pass_90d: 'sandbox_all_access_pass_90d',
};

export function paidOutputForTool(tool: string): PaidOutput | undefined {
  return PAID_OUTPUTS.find((output) => output.tool === tool);
}

export function passCanCoverTool(tool: string, passType: string): boolean {
  return paidOutputForTool(tool)?.allowedPasses.includes(passType as PassType) ?? false;
}

export function creditCostForOutput(
  tool: string,
  input: { unitCount?: number; pageCount?: number | null; wordCount?: number | null; characterCount?: number | null } = {},
): number {
  const output = paidOutputForTool(tool);
  if (!output) throw new Error('Unsupported paid output.');
  if (!output.available) throw new Error('This paid output is not available yet.');
  const units = input.unitCount ?? 1;
  if (!Number.isSafeInteger(units) || units < 1 || units > DATABASE_INTEGER_MAX || (output.maxUnitCount !== null && units > output.maxUnitCount)) {
    throw new Error(output.maxUnitCount === null
      ? 'Choose a positive whole number of units.'
      : `Choose between 1 and ${output.maxUnitCount} ${output.unitLabel}.`);
  }
  if (output.pricingMode === 'per_character_block') {
    if (units !== 1) throw new Error('Translate is priced as one source at a time.');
    if (input.pageCount != null || input.wordCount != null) throw new Error('Translate is priced by Unicode characters, not pages or words.');
    const count = input.characterCount;
    if (!Number.isSafeInteger(count) || (count as number) < 1 || (count as number) > (output.maxPageCount ?? DATABASE_INTEGER_MAX)) {
      throw new Error('Choose a positive whole-number Unicode character count.');
    }
    return output.creditCost * Math.ceil((count as number) / (output.pageBlockSize ?? 10_000));
  }
  if (output.pricingMode === 'per_page_block') {
    if (input.characterCount !== undefined && input.characterCount !== null) throw new Error('A character count is only valid for Translate blocks.');
    if (units !== 1) throw new Error(`${output.inputKind === 'words' ? 'Word-block' : 'Document'} exports are priced as one input at a time.`);
    if (input.pageCount !== undefined && input.pageCount !== null && input.wordCount !== undefined && input.wordCount !== null) {
      throw new Error('Choose either a page count or a word count, not both.');
    }
    if (output.inputKind === 'words' && input.pageCount != null) throw new Error('This output is priced by words, not pages.');
    if (output.inputKind !== 'words' && input.wordCount != null) throw new Error('This output is priced by pages, not words.');
    const count = input.pageCount ?? input.wordCount;
    if (!Number.isSafeInteger(count) || (count as number) < 1 || (count as number) > (output.maxPageCount ?? DATABASE_INTEGER_MAX)) {
      throw new Error(`Choose a positive whole-number ${output.inputKind === 'words' ? 'word' : 'page'} count.`);
    }
    return output.creditCost * Math.ceil((count as number) / (output.pageBlockSize ?? 10));
  }
  if (input.pageCount !== undefined && input.pageCount !== null) {
    throw new Error('A page count is only valid for OCR exports.');
  }
  if (input.wordCount !== undefined && input.wordCount !== null) {
    throw new Error('A word count is only valid for word-block exports.');
  }
  if (input.characterCount !== undefined && input.characterCount !== null) {
    throw new Error('A character count is only valid for Translate blocks.');
  }
  if (output.pricingMode === 'per_unit') {
    const cost = output.creditCost * units;
    if (!Number.isSafeInteger(cost) || cost > DATABASE_INTEGER_MAX) throw new Error('The export unit count is too large.');
    return cost;
  }
  return output.creditCost;
}

export function sandboxAnchorCode(sku: string): string | undefined {
  return Object.entries(SANDBOX_SKU_BY_CODE).find(([, sandboxSku]) => sandboxSku === sku)?.[0];
}

/** Display the public anchor price beside a zero-price sandbox checkout. */
export function sandboxDisplayPriceCents(sku: string): number {
  const anchorCode = sandboxAnchorCode(sku);
  return anchorCode ? getPricingProduct(anchorCode)?.price_cents ?? 0 : 0;
}

export function isFreeCoreRoute(path: string): boolean {
  const normalized = path.split(/[?#]/, 1)[0].replace(/\/$/, '') || '/';
  return FREE_CORE_ROUTES.includes(normalized);
}
