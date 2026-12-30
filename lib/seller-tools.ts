export type SellerPlatform = 'etsy' | 'ebay' | 'shopify';

export type SellerFeePreset = {
  platform: SellerPlatform;
  label: string;
  listingFee: number | null;
  transactionFeePercent: number | null;
  processingFeePercent: number | null;
  processingFixedFee: number | null;
  offsiteAdPercent: number | null;
  source: string;
  lastVerifiedDate: string;
  verified: boolean;
};

/**
 * Etsy values are the founder-supplied December 2026 reference in the build
 * brief. Other marketplaces deliberately have no invented numeric preset.
 */
export const SELLER_FEE_PRESETS: readonly SellerFeePreset[] = [
  {
    platform: 'etsy', label: 'Etsy US — December 2026 reference', listingFee: 0.20,
    transactionFeePercent: 6.5, processingFeePercent: 3, processingFixedFee: 0.25,
    offsiteAdPercent: 15, source: 'Founder-supplied Etsy US reference in BUILD_SPEC v2; verify before live use.',
    lastVerifiedDate: '2026-12', verified: true,
  },
  {
    platform: 'ebay', label: 'eBay — enter verified fees', listingFee: null,
    transactionFeePercent: null, processingFeePercent: null, processingFixedFee: null,
    offsiteAdPercent: null, source: 'No numeric fee preset assumed; enter your current marketplace terms.',
    lastVerifiedDate: '', verified: false,
  },
  {
    platform: 'shopify', label: 'Shopify — enter verified fees', listingFee: null,
    transactionFeePercent: null, processingFeePercent: null, processingFixedFee: null,
    offsiteAdPercent: null, source: 'No numeric fee preset assumed; enter your current plan and payment terms.',
    lastVerifiedDate: '', verified: false,
  },
];

export type SellerEconomicsInput = {
  salePrice: number;
  listingFee: number;
  transactionFeePercent: number;
  processingFeePercent: number;
  processingFixedFee: number;
  shippingCost: number;
  supplierCost: number;
  advertisingCost: number;
  fixedCost?: number;
};

function nonNegative(value: number, label: string) {
  if (!Number.isFinite(value) || value < 0) throw new Error(`${label} must be a non-negative number.`);
  return value;
}

function percent(value: number, label: string) {
  nonNegative(value, label);
  if (value > 100) throw new Error(`${label} cannot exceed 100%.`);
  return value;
}

/** Calculate only from the merchant's actual inputs; no sales or demand estimate. */
export function calculateSellerEconomics(input: SellerEconomicsInput) {
  const salePrice = nonNegative(input.salePrice, 'Sale price');
  if (salePrice <= 0) throw new Error('Sale price must be greater than zero.');
  const listingFee = nonNegative(input.listingFee, 'Listing fee');
  const transactionFeePercent = percent(input.transactionFeePercent, 'Transaction fee');
  const processingFeePercent = percent(input.processingFeePercent, 'Processing fee');
  const processingFixedFee = nonNegative(input.processingFixedFee, 'Fixed processing fee');
  const shippingCost = nonNegative(input.shippingCost, 'Shipping cost');
  const supplierCost = nonNegative(input.supplierCost, 'Supplier cost');
  const advertisingCost = nonNegative(input.advertisingCost, 'Advertising cost');
  const fixedCost = nonNegative(input.fixedCost ?? 0, 'Fixed cost');
  const transactionFee = salePrice * transactionFeePercent / 100;
  const processingFee = salePrice * processingFeePercent / 100;
  const variableCost = listingFee + transactionFee + processingFee + processingFixedFee + shippingCost + supplierCost + advertisingCost;
  const profitPerUnit = salePrice - variableCost;
  const percentageMargin = 1 - (transactionFeePercent + processingFeePercent) / 100;
  const breakEvenSalePrice = percentageMargin > 0
    ? roundMoney((listingFee + processingFixedFee + shippingCost + supplierCost + advertisingCost) / percentageMargin)
    : null;
  return {
    salePrice,
    transactionFee: roundMoney(transactionFee),
    processingFee: roundMoney(processingFee),
    totalVariableCost: roundMoney(variableCost),
    profitPerUnit: roundMoney(profitPerUnit),
    netAfterFixedCost: roundMoney(profitPerUnit - fixedCost),
    breakEvenUnits: fixedCost > 0 && profitPerUnit > 0 ? Math.ceil(fixedCost / profitPerUnit) : null,
    breakEvenSalePrice,
  };
}

function roundMoney(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export type ListingAudit = {
  wordCount: number;
  characterCount: number;
  duplicateTerms: string[];
  themeCoverage: number | null;
  missingThemes: string[];
  checklist: Array<{ label: string; complete: boolean }>;
  disclaimer: string;
};

const STOP_WORDS = new Set(['the', 'and', 'for', 'with', 'from', 'your', 'you', 'are', 'this', 'that', 'have', 'has', 'was', 'were', 'into', 'about', 'their', 'them', 'they', 'our', 'your']);

export function listingWords(value: string): string[] {
  return value.toLowerCase().match(/[a-z0-9][a-z0-9'-]*/g) ?? [];
}

/** Basic draft analysis, explicitly not search-volume or demand measurement. */
export function analyzeListingText(value: string, themes = ''): ListingAudit {
  const words = listingWords(value);
  const counts = new Map<string, number>();
  words.filter((word) => !STOP_WORDS.has(word)).forEach((word) => counts.set(word, (counts.get(word) ?? 0) + 1));
  const duplicateTerms = [...counts.entries()].filter(([, count]) => count > 1).map(([term]) => term).sort();
  const themeTerms = [...new Set(listingWords(themes))];
  const missingThemes = themeTerms.filter((theme) => !words.includes(theme));
  const themeCoverage = themeTerms.length ? Math.round((themeTerms.length - missingThemes.length) / themeTerms.length * 100) : null;
  const lower = value.toLowerCase();
  return {
    wordCount: words.length,
    characterCount: value.length,
    duplicateTerms,
    themeCoverage,
    missingThemes,
    checklist: [
      { label: 'Title states the product and key differentiator', complete: words.length >= 3 },
      { label: 'Description includes material, size, and use', complete: /\b(material|cotton|leather|wood|size|large|small|use|wear)\b/.test(lower) },
      { label: 'Images are owned or licensed and show the product', complete: /\b(image|photo|picture)\b/.test(lower) },
      { label: 'Attributes and care/policy details are included', complete: /\b(care|wash|return|shipping|dimension|color|colour)\b/.test(lower) },
      { label: 'Keywords are relevant to this listing, not copied metrics', complete: duplicateTerms.length === 0 },
    ],
    disclaimer: 'Not search volume or demand. This is a basic draft and tag review only.',
  };
}

export type ReviewPhrase = { phrase: string; count: number };

/** Count phrases in reviews the user pasted; no review scraping or sentiment claim. */
export function reviewInsights(reviews: string): { reviewCount: number; phrases: ReviewPhrase[] } {
  const lines = reviews.split(/\r?\n/);
  const hasLabels = lines.some((line) => /^\s*Review\s+\d+\s*$/i.test(line));
  let reviewsList: string[];
  if (hasLabels) {
    const labelled: string[][] = [];
    let current: string[] | null = null;
    for (const line of lines) {
      if (/^\s*Review\s+\d+\s*$/i.test(line)) {
        if (current) labelled.push(current);
        current = [];
      } else if (current) current.push(line);
      else if (line.trim()) current = [line];
    }
    if (current) labelled.push(current);
    reviewsList = labelled.map((items) => items.join(' ').trim()).filter(Boolean);
  } else {
    reviewsList = reviews.split(/\n\s*\n/).map((item) => item.trim()).filter(Boolean);
  }
  const counts = new Map<string, number>();
  for (const review of reviewsList) {
    const words = listingWords(review).filter((word) => !STOP_WORDS.has(word));
    for (let index = 0; index < words.length - 1; index += 1) {
      const phrase = `${words[index]} ${words[index + 1]}`;
      counts.set(phrase, (counts.get(phrase) ?? 0) + 1);
    }
  }
  return {
    reviewCount: reviewsList.length,
    phrases: [...counts.entries()].map(([phrase, count]) => ({ phrase, count })).sort((a, b) => b.count - a.count || a.phrase.localeCompare(b.phrase)).slice(0, 30),
  };
}

export type ExperimentVariant = {
  id: string;
  name: string;
  title: string;
  price: number;
  imageNote: string;
  metrics: Record<string, number>;
  startedAt: string;
  endedAt: string | null;
};

export function validateExperimentVariant(variant: ExperimentVariant) {
  if (!variant.id.trim() || !variant.name.trim() || !variant.title.trim()) throw new Error('Variant name, title, and ID are required.');
  if (!Number.isFinite(variant.price) || variant.price < 0) throw new Error('Variant price must be non-negative.');
  if (!variant.startedAt || Number.isNaN(new Date(variant.startedAt).getTime())) throw new Error('Enter a valid start date.');
  if (variant.endedAt && Number.isNaN(new Date(variant.endedAt).getTime())) throw new Error('Enter a valid end date.');
  if (variant.endedAt && new Date(variant.endedAt) < new Date(variant.startedAt)) throw new Error('End date cannot be before the start date.');
  if (Object.values(variant.metrics).some((value) => !Number.isFinite(value) || value < 0)) throw new Error('Metrics must be non-negative numbers.');
  return variant;
}

export function experimentToCsv(variants: ExperimentVariant[]) {
  const header = ['id', 'name', 'title', 'price', 'image_note', 'started_at', 'ended_at', 'metrics_json'];
  const escape = (value: unknown) => {
    let text = String(value ?? '');
    // Prevent spreadsheet formula execution when a user-pasted value is opened in Excel/Sheets.
    if (/^\s*[=+\-@]/.test(text)) text = `'${text}`;
    return `"${text.replace(/"/g, '""')}"`;
  };
  return [header.join(','), ...variants.map((variant) => [variant.id, variant.name, variant.title, variant.price, variant.imageNote, variant.startedAt, variant.endedAt ?? '', JSON.stringify(variant.metrics)].map(escape).join(','))].join('\n');
}
