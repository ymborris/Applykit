import type { NicheInterest } from '@/lib/niche-interest';
export type { NicheInterest };

export type NicheConstraints = {
  keyword: string;
  platform: string;
  /** physical, digital, or pod (print on demand). */
  productType: string;
  budget: string;
  time: string;
  country: string;
  language: string;
  riskTolerance: string;
  skills: string;
};

export const defaultNicheConstraints: NicheConstraints = {
  keyword: 'fashion', platform: 'etsy', productType: 'physical', budget: 'low', time: 'weekend', country: 'CM', language: 'en', riskTolerance: 'medium', skills: 'beginner',
};

export type EvidenceBadge = 'Verified' | 'Editorial' | 'AI estimate' | 'ApplyKit user interest';

export type EvidenceLink = {
  label: string;
  url: string;
  badge: EvidenceBadge;
  /** Editorial record/review date, not a claim of live market measurement. */
  date: string;
  note: string;
};

export type FitFactor = {
  id: string;
  label: string;
  /** Zero-to-one-hundred editorial, input-alignment, or user-input score. */
  score: number;
  weight: number;
  points: number;
  explanation: string;
  badge: EvidenceBadge;
};

export type PlatformChoice = {
  name: string;
  reason: string;
  url: string;
  badge: EvidenceBadge;
  lastCheckedDate: string;
};

export type PlatformRecommendation = {
  primary: PlatformChoice;
  backup: PlatformChoice;
  badge: EvidenceBadge;
};

export type SellingPlan = {
  positioning: string;
  offer: string;
  firstProducts: string[];
  /** A formula and next step, never an invented price or margin quote. */
  priceMarginSummary: string;
  setupSteps: string[];
  organicPlan: string[];
  risks: string[];
};

export type PlannerOutlineDay = {
  day: number;
  label: string;
  description: string;
  toolHref: string;
  toolLabel: string;
};

export type PlannerOutlineWeek = {
  week: number;
  label: string;
  rhythm: string;
};

export type PlannerOutline = {
  daily: PlannerOutlineDay[];
  weekly: PlannerOutlineWeek[];
};

export type SupplierOption = {
  name: string;
  url: string;
  lastCheckedDate: string;
  badge: EvidenceBadge;
  note: string;
};

export type PlannerTask = {
  id: string;
  title: string;
  description: string;
  toolHref: string;
  toolLabel: string;
  done: boolean;
  notes: string;
};

export type PlannerMetrics = {
  views: string;
  saves: string;
  clicks: string;
  sales: string;
};

export type PlannerWeek = {
  week: number;
  publishRhythm: string;
  engagement: string;
  metrics: PlannerMetrics;
  keywordPriceAdjustment: string;
  reorderWinner: string;
  done: boolean;
};

export type LaunchBoardStatus = 'Idea' | 'Validating' | 'Listed' | 'Selling';

export type PlannerProgress = {
  daily: PlannerTask[];
  weekly: PlannerWeek[];
  launchBoard: { status: LaunchBoardStatus; updatedAt: string | null };
};

export type NicheReport = {
  id: string;
  rank: number;
  title: string;
  audience: string;
  problem: string;
  matchType: 'direct' | 'related' | 'editorial-fallback';
  fitScore: number;
  fitBreakdown: FitFactor[];
  productIdeas: string[];
  platformRecommendation: PlatformRecommendation;
  sellingPlan: SellingPlan;
  risks: string[];
  evidenceLinks: EvidenceLink[];
  plannerOutline: PlannerOutline;
  /** Full modules are present only in authenticated report responses. */
  plannerTemplate: PlannerProgress;
  platformComparison: PlatformChoice[];
  supplierComparison: SupplierOption[];
  badge: EvidenceBadge;
  /**
   * Real first-party ApplyKit engagement counters (report unlocks, saved
   * planner progress, custom research requests). `value` is populated only at
   * the privacy threshold (n≥20, dated); below it the UI hides the panel
   * entirely. Never fabricated — see lib/niche-interest.ts.
   */
  interest: NicheInterest;
};

/** The only niche body allowed in a logged-out teaser. */
export type PublicNiche = Omit<NicheReport, 'plannerTemplate' | 'platformComparison' | 'supplierComparison'>;

/**
 * Deliberately metadata-only and intentionally has no id/locked flag in the
 * wire payload: rank, title, and one-line audience are the entire locked card.
 */
export type LockedNicheMetadata = {
  rank: number;
  title: string;
  audience: string;
};

export type NicheTeaser = {
  reportKey: string;
  constraints: NicheConstraints;
  niches: Array<PublicNiche | LockedNicheMetadata>;
  unlocked: false;
  fallback: boolean;
  requiresAccount?: boolean;
  nearest?: Array<{ title: string; audience: string }>;
  /** Present only for an authenticated, rate-limited custom editorial fallback. */
  customRequest?: string;
  customRequestId?: string;
  customRequestStatus?: { id: string | null; createdAt: string | null; rateRemaining: number | null; alreadyCreated?: boolean };
};

export type NicheReportSet = {
  reportKey: string;
  constraints: NicheConstraints;
  niches: NicheReport[];
  fallback: boolean;
  customRequest?: string;
};

export type SavedPlanner = {
  nicheId: string;
  planner: PlannerProgress;
  updatedAt: string;
};

export type LaunchReportPayload = {
  report: NicheReportSet;
  planners: SavedPlanner[];
};

export type NicheBoardSummary = {
  reportKey: string;
  title: string;
  audience: string;
  nicheCount: number;
  updatedAt: string;
};
