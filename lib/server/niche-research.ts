import { createHash } from 'node:crypto';
import type {
  EvidenceLink,
  FitFactor,
  LockedNicheMetadata,
  NicheConstraints,
  NicheReport,
  NicheReportSet,
  NicheTeaser,
  PlatformChoice,
  PlannerOutline,
  PlannerProgress,
  PublicNiche,
  SupplierOption,
} from '@/lib/niche-types';
import { defaultNicheConstraints } from '@/lib/niche-types';

export const NICHE_EDITORIAL_DATE = '2026-12-28';

export class NicheInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NicheInputError';
  }
}

type ScoreName = 'demand' | 'competition' | 'margin' | 'effort' | 'ipRisk' | 'seasonality';
type Scores = Record<ScoreName, number>;
type MatchType = 'direct' | 'related' | 'editorial-fallback';

type NicheCard = {
  id: string;
  title: string;
  tags: string[];
  relatedIds: string[];
  audience: string;
  problem: string;
  productIdeas: string[];
  platforms: string[];
  productTypes: string[];
  budgetBands: string[];
  timeBands: string[];
  countries: string[];
  languages: string[];
  skills: string[];
  riskTolerance: string[];
  seasonality: string;
  competition: 'Low' | 'Medium' | 'High';
  effort: 'Low' | 'Medium' | 'High';
  margin: 'Low' | 'Medium' | 'High';
  ipRisk: 'Low' | 'Medium' | 'High';
  editorialNote: string;
  positioning: string;
  offer: string;
  scores: Scores;
  sourceUrls: EvidenceLink[];
};

/**
 * These are editorial review links, not retrieved market data. The date is the
 * date the link was curated; the note deliberately prevents a metric claim.
 */
const evidence = (label: string, url: string): EvidenceLink => ({
  label, url, badge: 'Editorial', date: NICHE_EDITORIAL_DATE,
  note: 'Editorial review link curated on this date; no live market metric was retrieved. Open it yourself to verify current information.',
});
const trends = (query: string) => `https://trends.google.com/trends/explore?q=${encodeURIComponent(query)}`;
const etsySearch = (query: string) => `https://www.etsy.com/search?q=${encodeURIComponent(query)}`;

/**
 * Curated editorial records, not a market-data feed. Scores are explicit
 * editorial fit judgments (higher is better), never search volumes or sales.
 */
export const NICHE_CARDS: readonly NicheCard[] = [
  {
    id: 'apparel-clothing', title: 'Apparel & clothing', tags: ['fashion', 'clothing', 'apparel', 'wear', 'outfit'],
    relatedIds: ['accessories', 'home-decor', 'digital-products'], audience: 'Independent clothing sellers and small apparel brands',
    problem: 'Standing out with consistent product photography and listing copy without a large design team.',
    productIdeas: ['Reversible linen-blend capsule tee', 'Original botanical print crewneck (POD)', 'Adjustable cotton bucket hat'],
    platforms: ['etsy', 'shopify', 'generic'], productTypes: ['physical', 'pod'], budgetBands: ['low', 'medium'], timeBands: ['weekend', 'part-time'],
    countries: ['CM', 'US', 'CA', 'GB', 'worldwide'], languages: ['en', 'fr'], skills: ['beginner', 'intermediate'], riskTolerance: ['low', 'medium', 'high'],
    seasonality: 'Editorial assessment: seasonal demand varies by garment and market; check current platform data.',
    competition: 'High', effort: 'Medium', margin: 'Medium', ipRisk: 'Medium',
    editorialNote: 'Use original designs and avoid copying brand logos, artwork, or competitor listings.',
    positioning: 'A focused capsule wardrobe for independent sellers who want consistent, original listing assets.',
    offer: 'Start with one coordinated outfit and a size guide, then expand only after observing listing engagement.',
    scores: { demand: 82, competition: 45, margin: 68, effort: 62, ipRisk: 60, seasonality: 55 },
    sourceUrls: [evidence('Manual demand review — Google Trends', trends('clothing')), evidence('Manual platform review — Etsy search', etsySearch('clothing'))],
  },
  {
    id: 'digital-products', title: 'Digital products & templates', tags: ['digital', 'template', 'planner', 'printable', 'download'],
    relatedIds: ['apparel-clothing', 'home-decor', 'education'], audience: 'Solopreneurs selling downloadable templates and planners',
    problem: 'Turning a useful template into a clear, trustworthy listing with consistent branding.',
    productIdeas: ['Weekly digital business planner', 'Editable social-media checklist template', 'Printable household budget tracker'],
    platforms: ['etsy', 'shopify', 'generic'], productTypes: ['digital'], budgetBands: ['low', 'medium'], timeBands: ['weekend', 'part-time', 'full-time'],
    countries: ['CM', 'US', 'CA', 'GB', 'worldwide'], languages: ['en', 'fr'], skills: ['beginner', 'intermediate'], riskTolerance: ['low', 'medium'],
    seasonality: 'Editorial assessment: evergreen templates may be useful year-round; verify current demand yourself.',
    competition: 'Medium', effort: 'Low', margin: 'High', ipRisk: 'Low',
    editorialNote: 'Use your own template artwork and disclose any third-party assets or licenses.',
    positioning: 'A practical digital-template shop for solopreneurs who want editable, ready-to-use planning tools.',
    offer: 'Launch one editable planner with a clear audience and instructions, then add a complementary checklist.',
    scores: { demand: 74, competition: 58, margin: 78, effort: 82, ipRisk: 82, seasonality: 85 },
    sourceUrls: [evidence('Manual demand review — Google Trends', trends('digital planner')), evidence('Manual platform review — Etsy search', etsySearch('digital planner'))],
  },
  {
    id: 'home-decor', title: 'Home décor & organization', tags: ['digital', 'home', 'decor', 'organization', 'interior', 'storage'],
    relatedIds: ['apparel-clothing', 'accessories', 'digital-products'], audience: 'Home organizers and small décor sellers',
    problem: 'Showing products in realistic spaces while keeping listing assets consistent.',
    productIdeas: ['Modular fabric storage bins', 'Original botanical wall print (POD)', 'Reusable pantry label set'],
    platforms: ['etsy', 'shopify', 'generic'], productTypes: ['physical', 'pod'], budgetBands: ['medium', 'high'], timeBands: ['part-time', 'full-time'],
    countries: ['CM', 'US', 'CA', 'GB', 'worldwide'], languages: ['en', 'fr'], skills: ['intermediate', 'advanced'], riskTolerance: ['medium', 'high'],
    seasonality: 'Editorial assessment: seasonal décor may perform differently by region; no live trend claim is made.',
    competition: 'Medium', effort: 'Medium', margin: 'Medium', ipRisk: 'Medium',
    editorialNote: 'Use user-owned or licensed room images and avoid trademarked room branding.',
    positioning: 'A room-ready organization collection for small décor sellers who need consistent visual presentation.',
    offer: 'Begin with one organization label or room-scene mockup and validate the listing before creating a collection.',
    scores: { demand: 68, competition: 55, margin: 72, effort: 58, ipRisk: 65, seasonality: 62 },
    sourceUrls: [evidence('Manual demand review — Google Trends', trends('home decor')), evidence('Manual platform review — Etsy search', etsySearch('home decor'))],
  },
  {
    id: 'accessories', title: 'Accessories & gifts', tags: ['accessory', 'accessories', 'gift', 'jewelry', 'bag'],
    relatedIds: ['apparel-clothing', 'home-decor', 'digital-products'], audience: 'Accessory makers and gift-focused sellers',
    problem: 'Creating gift-ready listing images and brand assets without unlicensed stock media.',
    productIdeas: ['Personalized initial necklace (POD)', 'Gift-ready cotton tote bag', 'Reusable gift-wrap set'],
    platforms: ['etsy', 'shopify', 'generic'], productTypes: ['physical', 'pod', 'digital'], budgetBands: ['low', 'medium'], timeBands: ['weekend', 'part-time'],
    countries: ['CM', 'US', 'CA', 'GB', 'worldwide'], languages: ['en', 'fr'], skills: ['beginner', 'intermediate'], riskTolerance: ['low', 'medium', 'high'],
    seasonality: 'Editorial assessment: gift seasons are region-specific and vary by product; review current platform data.',
    competition: 'Medium', effort: 'Medium', margin: 'High', ipRisk: 'Medium',
    editorialNote: 'Avoid copying designer jewelry, brand marks, or copyrighted gift artwork.',
    positioning: 'Gift-ready accessory listings for makers who want a clear, personal presentation without copied artwork.',
    offer: 'Test one personalized accessory listing and a gift-guide mockup before committing to a larger catalog.',
    scores: { demand: 72, competition: 52, margin: 75, effort: 60, ipRisk: 55, seasonality: 60 },
    sourceUrls: [evidence('Manual demand review — Google Trends', trends('accessories gifts')), evidence('Manual platform review — Etsy search', etsySearch('accessories'))],
  },
  {
    id: 'education', title: 'Education & study aids', tags: ['education', 'study', 'worksheet', 'lesson', 'teacher'],
    relatedIds: ['digital-products', 'home-decor', 'accessories'], audience: 'Teachers and independent educators creating study materials',
    problem: 'Packaging review materials into clear, trustworthy listing assets.',
    productIdeas: ['Printable multiplication study pack', 'Editable lesson planning template', 'Classroom behavior checklist'],
    platforms: ['etsy', 'shopify', 'generic'], productTypes: ['digital', 'physical'], budgetBands: ['low'], timeBands: ['weekend', 'part-time', 'full-time'],
    countries: ['CM', 'US', 'CA', 'GB', 'worldwide'], languages: ['en', 'fr'], skills: ['beginner', 'intermediate'], riskTolerance: ['low', 'medium'],
    seasonality: 'Editorial assessment: academic calendars affect timing; verify current demand and local schedules yourself.',
    competition: 'Medium', effort: 'Low', margin: 'Medium', ipRisk: 'High',
    editorialNote: 'Create original worksheets and review textbook, assessment, and publisher copyright.',
    positioning: 'Original study aids for teachers and independent educators who need clear, reusable review materials.',
    offer: 'Start with one original worksheet or study checklist and validate its usefulness before building a lesson pack.',
    scores: { demand: 66, competition: 62, margin: 70, effort: 78, ipRisk: 85, seasonality: 45 },
    sourceUrls: [evidence('Manual demand review — Google Trends', trends('study worksheets')), evidence('Manual platform review — Etsy search', etsySearch('study worksheets'))],
  },
  {
    id: 'food-drinks', title: 'Food & drink accessories', tags: ['food', 'drink', 'kitchen', 'recipe', 'coffee'],
    relatedIds: ['home-decor', 'accessories', 'digital-products'], audience: 'Home cooks and small food-accessory sellers',
    problem: 'Presenting useful kitchen accessories clearly without copying another brand’s photography.',
    productIdeas: ['Reusable coffee filter set', 'Original recipe-card printable pack', 'Insulated travel mug sleeve'],
    platforms: ['etsy', 'shopify', 'generic'], productTypes: ['physical', 'digital'], budgetBands: ['low', 'medium'], timeBands: ['weekend', 'part-time'],
    countries: ['CM', 'US', 'CA', 'GB', 'worldwide'], languages: ['en', 'fr'], skills: ['beginner', 'intermediate'], riskTolerance: ['low', 'medium'],
    seasonality: 'Editorial assessment: food and drink timing varies by season and region; verify locally.',
    competition: 'Medium', effort: 'Medium', margin: 'Medium', ipRisk: 'Medium',
    editorialNote: 'Use original recipe text and images; check food-contact material and labeling rules for physical products.',
    positioning: 'Practical kitchen accessories and original recipe assets for home cooks.',
    offer: 'Test one reusable accessory or printable recipe pack before adding a coordinated collection.',
    scores: { demand: 70, competition: 54, margin: 66, effort: 60, ipRisk: 62, seasonality: 58 },
    sourceUrls: [evidence('Manual demand review — Google Trends', trends('kitchen accessories')), evidence('Manual platform review — Etsy search', etsySearch('kitchen accessories'))],
  },
  {
    id: 'pet-products', title: 'Pet products & gifts', tags: ['pet', 'pets', 'dog', 'cat', 'animal'],
    relatedIds: ['accessories', 'home-decor', 'apparel-clothing'], audience: 'Pet owners and small pet-accessory sellers',
    problem: 'Creating distinctive, safe-looking pet gifts and clear listing assets without copied designs.',
    productIdeas: ['Personalized pet bandana (POD)', 'Reusable pet treat pouch', 'Printable pet-care reminder cards'],
    platforms: ['etsy', 'shopify', 'generic'], productTypes: ['physical', 'pod', 'digital'], budgetBands: ['low', 'medium'], timeBands: ['weekend', 'part-time'],
    countries: ['CM', 'US', 'CA', 'GB', 'worldwide'], languages: ['en', 'fr'], skills: ['beginner', 'intermediate'], riskTolerance: ['low', 'medium'],
    seasonality: 'Editorial assessment: gift timing varies by region and occasion; check current demand manually.',
    competition: 'Medium', effort: 'Medium', margin: 'Medium', ipRisk: 'Medium',
    editorialNote: 'Use original pet artwork and avoid animal-brand logos; review product-safety claims before selling.',
    positioning: 'Personalized pet accessories and practical care assets for pet owners.',
    offer: 'Start with one pet bandana or care-card set and validate the listing before expanding.',
    scores: { demand: 73, competition: 50, margin: 70, effort: 58, ipRisk: 66, seasonality: 57 },
    sourceUrls: [evidence('Manual demand review — Google Trends', trends('pet gifts')), evidence('Manual platform review — Etsy search', etsySearch('pet gifts'))],
  },
  {
    id: 'beauty-care', title: 'Beauty & personal care', tags: ['beauty', 'skincare', 'self-care', 'bath', 'cosmetic'],
    relatedIds: ['accessories', 'apparel-clothing', 'digital-products'], audience: 'Independent beauty sellers and self-care brands',
    problem: 'Building trustworthy product listings without unlicensed imagery or unsupported claims.',
    productIdeas: ['Reusable cotton makeup pouch', 'Original self-care routine printable', 'Personalized gift-ready bath caddy'],
    platforms: ['etsy', 'shopify', 'generic'], productTypes: ['physical', 'pod', 'digital'], budgetBands: ['low', 'medium'], timeBands: ['weekend', 'part-time'],
    countries: ['CM', 'US', 'CA', 'GB', 'worldwide'], languages: ['en', 'fr'], skills: ['beginner', 'intermediate'], riskTolerance: ['low', 'medium'],
    seasonality: 'Editorial assessment: self-care timing varies by region and occasion; no live trend claim is made.',
    competition: 'High', effort: 'Medium', margin: 'Medium', ipRisk: 'High',
    editorialNote: 'Avoid copied formulas, brand marks, and unsupported cosmetic or medical claims; review local product rules.',
    positioning: 'Thoughtful personal-care accessories and original routine assets for independent sellers.',
    offer: 'Test one reusable accessory or printable routine before adding a coordinated gift set.',
    scores: { demand: 76, competition: 42, margin: 64, effort: 56, ipRisk: 48, seasonality: 54 },
    sourceUrls: [evidence('Manual demand review — Google Trends', trends('self care gifts')), evidence('Manual platform review — Etsy search', etsySearch('self care gifts'))],
  },
];

const platformDetails: Record<string, { name: string; url: string }> = {
  etsy: { name: 'Etsy', url: 'https://www.etsy.com/sell' },
  shopify: { name: 'Shopify', url: 'https://www.shopify.com/pricing' },
  generic: { name: 'Your own storefront', url: '/seller/studio?tab=listing' },
};

function normalize(value: string) {
  return value.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').trim();
}

function includesValue(values: string[], selected: string) {
  return values.includes('worldwide') || values.includes(selected);
}

function directMatch(card: NicheCard, keyword: string) {
  const normalized = normalize(keyword);
  if (!normalized) return false;
  return card.tags.some((tag) => normalized === tag || normalized.includes(tag) || tag.includes(normalized));
}

function platformChoice(id: string, reason: string): PlatformChoice {
  const platform = platformDetails[id] ?? platformDetails.generic;
  return {
    name: platform.name, reason, url: platform.url, badge: 'Editorial', lastCheckedDate: NICHE_EDITORIAL_DATE,
  };
}

function platformRecommendation(card: NicheCard, input: NicheConstraints) {
  const preferredSupported = card.platforms.includes(input.platform);
  const ordered = preferredSupported
    ? [input.platform, ...card.platforms.filter((platform) => platform !== input.platform)]
    : [...card.platforms];
  const primaryId = ordered[0] ?? card.platforms[0] ?? 'generic';
  const backupId = ordered.find((platform) => platform !== primaryId) ?? 'generic';
  const primary = platformChoice(primaryId, preferredSupported
    ? 'Matches your preferred platform and the curated product format.'
    : `Your preferred ${input.platform} is not a curated fit for this card; this is the closest supported option to review.`);
  const backup = platformChoice(backupId, 'A secondary option to compare after reviewing current fees, audience, and setup requirements.');
  return { primary, backup, badge: 'Editorial' as const };
}

function platformComparison(card: NicheCard): PlatformChoice[] {
  return card.platforms.map((id) => platformChoice(id, 'Curated platform fit; review current seller rules, fees, and audience fit before publishing.'));
}

function supplierComparison(card: NicheCard, input: NicheConstraints): SupplierOption[] {
  const primary = platformRecommendation(card, input).primary;
  return [
    {
      name: 'Official platform terms review', url: primary.url, lastCheckedDate: NICHE_EDITORIAL_DATE, badge: 'Editorial',
      note: 'Editorial record date only. Re-check current fees, seller rules, and shipping terms before publishing.',
    },
    {
      name: 'Your supplier / production quote', url: '', lastCheckedDate: '', badge: 'Editorial',
      note: 'No supplier or price is assumed. Obtain a real quote and enter it in the margin calculator.',
    },
    {
      name: 'Artwork / template license review', url: '', lastCheckedDate: '', badge: 'Editorial',
      note: 'Use user-owned or licensed assets and record the license yourself; ApplyKit does not clear third-party rights.',
    },
  ];
}

function sellingPlan(card: NicheCard, input: NicheConstraints): NicheReport['sellingPlan'] {
  const recommendation = platformRecommendation(card, input);
  const platformName = recommendation.primary.name;
  const setupSteps = platformName === 'Etsy'
    ? ['Review current Etsy seller rules and fee schedule.', 'Prepare the first product photos and a clear listing title.', 'Publish one test listing and inspect the preview before promoting it.']
    : platformName === 'Shopify'
      ? ['Set up store, payment, and returns settings.', 'Review current Shopify fees and checkout settings.', 'Publish a draft product page and test the purchase path.']
      : ['Choose a storefront and confirm payment and returns settings.', 'Prepare the listing assets and product details.', 'Publish a test page and review it on a phone and desktop.'];
  return {
    positioning: card.positioning,
    offer: card.offer,
    firstProducts: card.productIdeas.slice(0, 3),
    priceMarginSummary: 'Set your own selling price from actual costs. Contribution = price − supplier cost − shipping − platform fee − other variable costs; margin = contribution ÷ price × 100. Use the unlocked calculator for suggested price and break-even units; no price or margin is assumed.',
    setupSteps,
    organicPlan: [
      'Publish one useful listing or test post rather than a large catalog at once.',
      'Create two short content pieces from the first product idea and review which topics earn saves or clicks.',
      'Use observed views, saves, clicks, and sales to adjust one keyword or price variable each week.',
    ],
    risks: [card.editorialNote, 'Review trademark, copyright, and marketplace rules before using brand names or third-party artwork.', 'Validate demand with real listing engagement; editorial scores are not sales forecasts.'],
  };
}

function studioLink(tab: string, card: NicheCard, extra: Record<string, string> = {}) {
  const params = new URLSearchParams({ tab, keyword: card.tags[0] ?? card.title, ...extra });
  return `/seller/studio?${params.toString()}`;
}

function plannerTemplate(card: NicheCard): PlannerProgress {
  const product = card.productIdeas[0];
  const themes = `${card.title} ${card.productIdeas.join(' ')}`;
  const daily: Array<[string, string, string, string]> = [
    ['Choose one product and audience', `Choose ${product} and write down the specific audience problem it solves.`, studioLink('mockup', card, { idea: product }), 'Create mockups'],
    ['Create original product mockups', `Use your own or licensed images to preview ${product}; do not copy another seller’s artwork.`, studioLink('mockup', card, { idea: product }), 'Create mockups'],
    ['Prepare exact-size listing assets', 'Create the listing images you need and check their dimensions before publishing.', studioLink('listing', card), 'Open listing pack'],
    ['Draft and check the listing', `Draft a clear title and description, then review themes: ${themes}.`, studioLink('keywords', card, { themes }), 'Open keyword research'],
    ['Publish one test listing', 'Publish one test listing manually on the recommended platform and inspect the preview.', studioLink('keywords', card), 'Open keyword research'],
    ['Create content and engage', 'Use your brand assets for one useful post and respond to early questions.', '/brand-kit', 'Open Brand Kit'],
    ['Measure and decide', 'Record observed views, saves, clicks, and sales; choose one next action without inventing missing metrics.', studioLink('keywords', card), 'Open metrics planner'],
  ];
  const dailyTasks = daily.map(([title, description, toolHref, toolLabel], index) => ({
    id: `day-${index + 1}`, title, description, toolHref, toolLabel, done: false, notes: '',
  }));
  const weekly = [
    {
      week: 1, publishRhythm: 'Validate: publish one test listing and one useful content piece; record a baseline.',
      engagement: 'Respond to comments and record recurring customer questions.', keywordPriceAdjustment: 'Keep the first keyword and price stable until you have observed engagement.',
      reorderWinner: 'Do not reorder yet; validate the first listing and actual costs.', done: false,
    },
    {
      week: 2, publishRhythm: 'Publish: add one complementary content piece and review the test listing preview.',
      engagement: 'Reply to questions and save recurring objections for the next listing iteration.', keywordPriceAdjustment: 'If views or clicks are observed, change only one keyword or price variable.',
      reorderWinner: 'Consider a small reorder only after reviewing observed sales and actual margin.', done: false,
    },
    {
      week: 3, publishRhythm: 'Improve: compare saves, clicks, and sales, then publish one focused improvement.',
      engagement: 'Turn recurring questions into clearer listing copy or a helpful follow-up post.', keywordPriceAdjustment: 'Test one keyword or price adjustment and record the before/after observed result.',
      reorderWinner: 'Reorder the clear winner only if its contribution and demand evidence support it.', done: false,
    },
    {
      week: 4, publishRhythm: 'Decide: scale, iterate, pivot, or stop based on the four-week evidence.',
      engagement: 'Document customer language and choose the next audience or content theme.', keywordPriceAdjustment: 'Carry forward only the adjustment supported by observed engagement; do not chase invented trends.',
      reorderWinner: 'Choose the next reorder candidate from observed sales and your actual margin calculator.', done: false,
    },
  ].map((week) => ({ ...week, metrics: { views: '', saves: '', clicks: '', sales: '' } }));
  return { daily: dailyTasks, weekly, launchBoard: { status: 'Idea', updatedAt: null } };
}

function plannerOutline(template: PlannerProgress): PlannerOutline {
  const weeklyLabels = ['Validate', 'Publish', 'Improve', 'Decide'];
  return {
    daily: template.daily.map((task, index) => ({
      day: index + 1, label: task.title, description: task.description, toolHref: task.toolHref, toolLabel: task.toolLabel,
    })),
    weekly: template.weekly.map((week, index) => ({
      week: week.week, label: `Week ${week.week} — ${weeklyLabels[index]}`, rhythm: week.publishRhythm,
    })),
  };
}

function constraintAlignment(card: NicheCard, input: NicheConstraints) {
  const checks = [
    { label: 'platform', selected: input.platform, ok: card.platforms.includes(input.platform) },
    { label: 'business model', selected: input.productType, ok: card.productTypes.includes(input.productType) },
    { label: 'budget', selected: input.budget, ok: includesValue(card.budgetBands, input.budget) },
    { label: 'time', selected: input.time, ok: includesValue(card.timeBands, input.time) },
    { label: 'country', selected: input.country, ok: includesValue(card.countries, input.country) },
    { label: 'language', selected: input.language, ok: includesValue(card.languages, input.language) },
    { label: 'skills', selected: input.skills, ok: card.skills.includes(input.skills) },
    { label: 'risk tolerance', selected: input.riskTolerance, ok: card.riskTolerance.includes(input.riskTolerance) },
  ];
  const matches = checks.filter((check) => check.ok).length;
  return {
    score: Math.round(matches / checks.length * 100),
    explanation: checks.map((check) => `${check.label} ${check.selected}: ${check.ok ? 'match' : 'review'}`).join('; '),
  };
}

/** Normalize to exactly 100 using largest remainders, so displayed weights add up. */
function normalizeWeights(weights: Record<string, number>) {
  const entries = Object.entries(weights).map(([key, value]) => {
    const raw = Math.max(0, value);
    return { key, raw };
  });
  const total = entries.reduce((sum, entry) => sum + entry.raw, 0) || 1;
  const normalized: Record<string, number> = {};
  let assigned = 0;
  const remainders = entries.map((entry) => {
    const exact = entry.raw / total * 100;
    const floor = Math.floor(exact);
    normalized[entry.key] = floor;
    assigned += floor;
    return { key: entry.key, remainder: exact - floor };
  }).sort((a, b) => b.remainder - a.remainder || a.key.localeCompare(b.key));
  let remaining = 100 - assigned;
  for (let index = 0; remaining > 0; index = (index + 1) % remainders.length) {
    normalized[remainders[index].key] += 1;
    remaining -= 1;
  }
  return normalized;
}

function scoreCard(card: NicheCard, input: NicheConstraints, matchType: MatchType) {
  const weights = normalizeWeights({
    keyword: 20, constraint: 15, demand: 12, competition: 10, margin: 15, effort: 10, ipRisk: 8, seasonality: 10,
  });
  if (input.budget === 'low') { weights.margin += 8; weights.demand -= 3; weights.competition += 3; }
  if (input.budget === 'high') { weights.demand += 5; weights.margin -= 5; }
  if (input.time === 'weekend' || input.time === 'part-time') { weights.effort += 8; weights.seasonality -= 3; }
  if (input.time === 'full-time') { weights.seasonality += 5; weights.effort -= 3; }
  if (input.riskTolerance === 'low') { weights.ipRisk += 8; weights.margin -= 3; }
  if (input.skills === 'beginner') { weights.effort += 5; weights.demand -= 2; }
  const finalWeights = normalizeWeights(weights);
  const alignment = constraintAlignment(card, input);
  const inputScore = matchType === 'direct' ? 100 : matchType === 'related' ? 35 : 20;
  const definitions: Array<{ id: string; label: string; score: number; explanation: string }> = [
    { id: 'keyword', label: 'Keyword relevance', score: inputScore, explanation: matchType === 'direct' ? 'The keyword or custom brief directly matches this curated card.' : matchType === 'related' ? 'A related curated card, not a direct keyword match.' : 'Editorial fallback for a custom request; no direct match is claimed.' },
    { id: 'constraint', label: 'Constraint alignment', score: alignment.score, explanation: alignment.explanation },
    { id: 'demand', label: 'Demand potential', score: card.scores.demand, explanation: 'Editorial demand-potential judgment only; no search volume or sales data.' },
    { id: 'competition', label: 'Competition fit', score: card.scores.competition, explanation: `Editorial competition band: ${card.competition}; higher fit means less competitive pressure.` },
    { id: 'margin', label: 'Margin potential', score: card.scores.margin, explanation: `Editorial margin band: ${card.margin}; actual margin requires your costs.` },
    { id: 'effort', label: 'Effort fit', score: card.scores.effort, explanation: `Editorial effort band: ${card.effort}; higher fit means easier execution.` },
    { id: 'ipRisk', label: 'IP risk fit', score: card.scores.ipRisk, explanation: `Editorial IP-risk band: ${card.ipRisk}; higher fit means lower review risk.` },
    { id: 'seasonality', label: 'Seasonality fit', score: card.scores.seasonality, explanation: card.seasonality },
  ];
  const factors: FitFactor[] = definitions.map((factor) => ({
    ...factor, weight: finalWeights[factor.id] ?? 0, points: 0, badge: 'Editorial',
  }));
  for (const factor of factors) factor.points = Math.round(factor.score * factor.weight) / 100;
  const fitScore = Math.max(0, Math.min(100, Math.round(factors.reduce((sum, factor) => sum + factor.points, 0))));
  return { fitScore, fitBreakdown: factors };
}

export type RankedNiche = {
  card: NicheCard;
  matchType: MatchType;
  fitScore: number;
  fitBreakdown: FitFactor[];
};

export type NicheBuildOptions = { allowFallback?: boolean; customRequest?: string };

export function rankNiches(input: NicheConstraints, options: NicheBuildOptions = {}): RankedNiche[] {
  const searchText = `${input.keyword} ${options.allowFallback ? options.customRequest ?? '' : ''}`.trim();
  const direct = NICHE_CARDS.filter((card) => directMatch(card, searchText));
  if (!direct.length && !options.allowFallback) return [];
  const directIds = new Set(direct.map((card) => card.id));
  const queue = [...direct];
  const queued = new Set(queue.map((card) => card.id));
  for (let index = 0; index < queue.length; index += 1) {
    for (const relatedId of queue[index].relatedIds) {
      const related = NICHE_CARDS.find((candidate) => candidate.id === relatedId);
      if (related && !queued.has(related.id)) { queue.push(related); queued.add(related.id); }
    }
  }
  if (options.allowFallback || queue.length < 3) {
    for (const card of NICHE_CARDS) if (!queued.has(card.id)) { queue.push(card); queued.add(card.id); }
  }
  const ranked = queue.slice(0, 8).map((card) => {
    const matchType: MatchType = directIds.has(card.id) ? 'direct' : !direct.length ? 'editorial-fallback' : 'related';
    return { card, matchType, ...scoreCard(card, input, matchType) };
  }).sort((a, b) => b.fitScore - a.fitScore
    || (a.matchType === 'direct' ? 0 : a.matchType === 'related' ? 1 : 2) - (b.matchType === 'direct' ? 0 : b.matchType === 'related' ? 1 : 2)
    || a.card.title.localeCompare(b.card.title));
  return ranked.slice(0, 3);
}

export function nearestNicheCards(input: NicheConstraints): NicheCard[] {
  const keyword = normalize(input.keyword);
  if (!keyword) return [...NICHE_CARDS].slice(0, 3);
  return [...NICHE_CARDS].sort((a, b) => {
    const aScore = a.tags.filter((tag) => keyword.includes(tag) || tag.includes(keyword)).length;
    const bScore = b.tags.filter((tag) => keyword.includes(tag) || tag.includes(keyword)).length;
    return bScore - aScore || a.title.localeCompare(b.title);
  }).slice(0, 3);
}

function fullReport(ranked: RankedNiche, rank: number, input: NicheConstraints): NicheReport {
  const { card } = ranked;
  const plan = sellingPlan(card, input);
  const template = plannerTemplate(card);
  return {
    id: card.id, rank, title: card.title, audience: card.audience, problem: card.problem,
    matchType: ranked.matchType, fitScore: ranked.fitScore, fitBreakdown: ranked.fitBreakdown,
    productIdeas: card.productIdeas.slice(0, 3), platformRecommendation: platformRecommendation(card, input),
    sellingPlan: plan, risks: plan.risks,
    evidenceLinks: card.sourceUrls, plannerOutline: plannerOutline(template), plannerTemplate: template,
    platformComparison: platformComparison(card), supplierComparison: supplierComparison(card, input), badge: 'Editorial',
    interest: { badge: 'ApplyKit user interest', value: null, note: 'No ApplyKit first-party interest events are connected; no interest count is shown.' },
  };
}

export function canonicalConstraints(input: NicheConstraints) {
  return {
    keyword: input.keyword, platform: input.platform, productType: input.productType, budget: input.budget,
    time: input.time, country: input.country, language: input.language, riskTolerance: input.riskTolerance, skills: input.skills,
  };
}

export function reportKeyFor(input: NicheConstraints, fallback = false, customRequest = '') {
  const trimmedCustomRequest = customRequest.trim();
  // A custom brief is meaningful only on the authorized editorial-fallback
  // path. Ignoring it for ordinary reports prevents a client from changing the
  // ranking input (or obtaining an unknown-keyword fallback) without a recorded
  // custom request.
  const payload = fallback && trimmedCustomRequest
    ? { constraints: canonicalConstraints(input), fallback, customRequest: trimmedCustomRequest }
    : { constraints: canonicalConstraints(input), fallback };
  return createHash('sha256').update(JSON.stringify(payload)).digest('hex').slice(0, 32);
}

export function buildReportSet(input: NicheConstraints, options: NicheBuildOptions = {}): NicheReportSet | null {
  const ranked = rankNiches(input, options);
  if (ranked.length !== 3) return null;
  const fallback = options.allowFallback === true;
  const customRequest = fallback ? options.customRequest?.trim() : undefined;
  return {
    reportKey: reportKeyFor(input, fallback, customRequest ?? ''),
    constraints: canonicalConstraints(input),
    niches: ranked.map((item, index) => fullReport(item, index + 1, input)),
    fallback,
    ...(customRequest ? { customRequest } : {}),
  };
}

/** Public #1 body plus metadata-only #2/#3. Full planner tasks never cross this boundary. */
export function buildTeaser(input: NicheConstraints, options: NicheBuildOptions = {}): NicheTeaser {
  const report = buildReportSet(input, options);
  const fallback = options.allowFallback === true;
  const customRequest = fallback ? options.customRequest?.trim() : undefined;
  if (!report) {
    return {
      reportKey: reportKeyFor(input, fallback, customRequest ?? ''), constraints: canonicalConstraints(input), niches: [], unlocked: false, fallback,
      requiresAccount: true, nearest: nearestNicheCards(input).map((card) => ({ title: card.title, audience: card.audience })),
      ...(customRequest ? { customRequest } : {}),
    };
  }
  const [first, ...rest] = report.niches;
  const publicFirst: PublicNiche = {
    id: first.id, rank: first.rank, title: first.title, audience: first.audience, problem: first.problem,
    matchType: first.matchType, fitScore: first.fitScore, fitBreakdown: first.fitBreakdown,
    productIdeas: first.productIdeas, platformRecommendation: first.platformRecommendation,
    sellingPlan: first.sellingPlan, risks: first.risks, evidenceLinks: first.evidenceLinks,
    plannerOutline: first.plannerOutline, badge: first.badge, interest: first.interest,
  };
  // Keep this wire object to exactly rank/title/audience. In particular, do not
  // send an id, planner template, product, platform pick, or strategy for #2/#3.
  const locked: LockedNicheMetadata[] = rest.map((niche) => ({ rank: niche.rank, title: niche.title, audience: niche.audience }));
  return {
    reportKey: report.reportKey, constraints: report.constraints, niches: [publicFirst, ...locked], unlocked: false, fallback,
    ...(customRequest ? { customRequest } : {}),
  };
}

function stringValue(source: Record<string, unknown>, key: string, fallback: string) {
  return typeof source[key] === 'string' ? (source[key] as string).trim() : fallback;
}

function oneOf(value: string, allowed: string[], fallback: string, label: string) {
  if (!allowed.includes(value)) throw new NicheInputError(`Choose a valid ${label}.`);
  return fallback && !value ? fallback : value;
}

export function normalizeNicheConstraints(value: unknown): NicheConstraints {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new NicheInputError('Send niche constraints as an object.');
  const source = value as Record<string, unknown>;
  const keyword = stringValue(source, 'keyword', defaultNicheConstraints.keyword);
  if (!keyword || keyword.length > 80) throw new NicheInputError('Enter a niche keyword between 1 and 80 characters.');
  const country = stringValue(source, 'country', defaultNicheConstraints.country).toUpperCase();
  if (!/^[A-Z]{2}$/.test(country)) throw new NicheInputError('Country must be a two-letter country code.');
  const language = stringValue(source, 'language', defaultNicheConstraints.language);
  if (!/^[a-zA-Z-]{2,20}$/.test(language)) throw new NicheInputError('Enter a valid language code.');
  const skills = stringValue(source, 'skills', defaultNicheConstraints.skills);
  if (!skills || skills.length > 80) throw new NicheInputError('Enter your skills or experience level.');
  return {
    keyword,
    platform: oneOf(stringValue(source, 'platform', defaultNicheConstraints.platform), ['etsy', 'shopify', 'generic'], defaultNicheConstraints.platform, 'platform'),
    productType: oneOf(stringValue(source, 'productType', defaultNicheConstraints.productType), ['physical', 'digital', 'pod'], defaultNicheConstraints.productType, 'business model'),
    budget: oneOf(stringValue(source, 'budget', defaultNicheConstraints.budget), ['low', 'medium', 'high'], defaultNicheConstraints.budget, 'budget'),
    time: oneOf(stringValue(source, 'time', defaultNicheConstraints.time), ['weekend', 'part-time', 'full-time'], defaultNicheConstraints.time, 'time available'),
    country,
    language,
    riskTolerance: oneOf(stringValue(source, 'riskTolerance', defaultNicheConstraints.riskTolerance), ['low', 'medium', 'high'], defaultNicheConstraints.riskTolerance, 'risk tolerance'),
    skills,
  };
}
