/**
 * ApplyKit pricing source of truth for server-side validation and migration
 * tooling. These rows are proposals until the corresponding Supabase row is
 * explicitly approved; importing this module never enables a live catalog.
 */
export type CatalogStatus = 'draft' | 'price_anchor' | 'approved' | 'sandbox' | 'retired';

export type PricingProduct = {
  code: string;
  name: string;
  price_cents: number;
  credits: number;
  duration_days: number | null;
  active: boolean;
  sort_order: number;
  currency: 'USD';
  product_type: 'credits' | 'entitlement';
  pass_type: string | null;
  is_sandbox: boolean;
  catalogStatus: CatalogStatus;
  providerPriceId: string | null;
};

export const PRICING_PRODUCTS: readonly PricingProduct[] = [
  { code: 'credits_single', name: 'Single photo credit', price_cents: 299, credits: 1, duration_days: null, active: false, sort_order: 10, currency: 'USD', product_type: 'credits', pass_type: null, is_sandbox: false, catalogStatus: 'price_anchor', providerPriceId: null },
  { code: 'credits_starter', name: 'Starter credit pack', price_cents: 499, credits: 5, duration_days: null, active: false, sort_order: 20, currency: 'USD', product_type: 'credits', pass_type: null, is_sandbox: false, catalogStatus: 'price_anchor', providerPriceId: null },
  { code: 'credits_creator', name: 'Creator credit pack', price_cents: 1499, credits: 20, duration_days: null, active: false, sort_order: 30, currency: 'USD', product_type: 'credits', pass_type: null, is_sandbox: false, catalogStatus: 'price_anchor', providerPriceId: null },
  { code: 'job_search_pass_30d', name: 'Job Search Pass — 30 days', price_cents: 799, credits: 0, duration_days: 30, active: false, sort_order: 40, currency: 'USD', product_type: 'entitlement', pass_type: 'job-search-pass', is_sandbox: false, catalogStatus: 'price_anchor', providerPriceId: null },
  // Future price anchors only. They are deliberately inactive and have no checkout.
  { code: 'pdf_image_plus_monthly', name: 'PDF/Image Plus — monthly anchor', price_cents: 499, credits: 0, duration_days: 30, active: false, sort_order: 90, currency: 'USD', product_type: 'entitlement', pass_type: 'pdf-image-plus', is_sandbox: false, catalogStatus: 'price_anchor', providerPriceId: null },
  { code: 'pdf_image_plus_yearly', name: 'PDF/Image Plus — yearly anchor', price_cents: 3900, credits: 0, duration_days: 365, active: false, sort_order: 91, currency: 'USD', product_type: 'entitlement', pass_type: 'pdf-image-plus', is_sandbox: false, catalogStatus: 'price_anchor', providerPriceId: null },
  { code: 'seller_pro_monthly', name: 'Seller Pro — monthly anchor', price_cents: 1299, credits: 0, duration_days: 30, active: false, sort_order: 92, currency: 'USD', product_type: 'entitlement', pass_type: 'seller-pro', is_sandbox: false, catalogStatus: 'price_anchor', providerPriceId: null },
  { code: 'seller_pro_yearly', name: 'Seller Pro — yearly anchor', price_cents: 9900, credits: 0, duration_days: 365, active: false, sort_order: 93, currency: 'USD', product_type: 'entitlement', pass_type: 'seller-pro', is_sandbox: false, catalogStatus: 'price_anchor', providerPriceId: null },
] as const;

export function getPricingProduct(code: string): PricingProduct | undefined {
  return PRICING_PRODUCTS.find((product) => product.code === code);
}

/** Founder-review proposals only; these rows are not live checkout products. */
export function proposedPricingProducts(): PricingProduct[] {
  return PRICING_PRODUCTS.filter((product) => product.catalogStatus === 'price_anchor');
}

/** Products actually approved and active in the database catalog. */
export function activePricingProducts(): PricingProduct[] {
  return PRICING_PRODUCTS.filter((product) => product.active && product.catalogStatus === 'approved');
}

/** The only products that may be exposed to a live checkout after DB approval. */
export function approvedPricingProducts(): PricingProduct[] {
  return activePricingProducts();
}

export function usdFromCents(cents: number): string {
  if (!Number.isInteger(cents) || cents < 0) throw new Error('Price must be a non-negative integer number of cents.');
  return (cents / 100).toFixed(2);
}

export type OrderProductSnapshot = {
  sku: string;
  name: string;
  product_type: 'credits' | 'entitlement';
  credit_quantity: number;
  interval_days: number | null;
  pass_type: string | null;
  price: number;
  currency: 'USD';
};

/** The exact shape persisted on purchases at order creation. */
export function orderProductSnapshot(product: PricingProduct): OrderProductSnapshot {
  if (!Number.isInteger(product.price_cents) || product.price_cents < 0) throw new Error('Invalid product price.');
  if (!Number.isInteger(product.credits) || product.credits < 0) throw new Error('Invalid product credit quantity.');
  return {
    sku: product.code,
    name: product.name,
    product_type: product.product_type,
    credit_quantity: product.credits,
    interval_days: product.duration_days,
    pass_type: product.pass_type,
    // Match jsonb_build_object's numeric price in the SQL snapshot.
    price: Number(usdFromCents(product.price_cents)),
    currency: product.currency,
  };
}

/** Current paid OCR/DOCX export authorization is a flat one-credit export. */
export const OCR_EXPORT_CREDIT_COST = 1;

/**
 * Planning helper for a possible future page-based tariff. It is deliberately
 * not used by the download route: a browser-supplied page count is untrusted,
 * and the current privacy-preserving export charges one fixed credit instead.
 */
export function ocrCreditsForPageCount(pageCount: number): number {
  if (!Number.isInteger(pageCount) || pageCount < 1) throw new Error('Page count must be a positive whole number.');
  return Math.ceil(pageCount / 10);
}

export function isJobSearchPassActive(
  entitlement: { product_pass_type: string; status: string; ends_at: string | null },
  now = new Date(),
): boolean {
  if (!['job-search-pass', 'job_search_pass_30d'].includes(entitlement.product_pass_type)) return false;
  if (entitlement.status !== 'active') return false;
  if (!entitlement.ends_at) return false;
  const expiry = new Date(entitlement.ends_at);
  return !Number.isNaN(expiry.getTime()) && expiry.getTime() > now.getTime();
}

/** Repurchase extends from max(now, current expiry); it never auto-renews. */
export function extendedJobSearchPassExpiry(currentExpiry: string | null, now = new Date(), durationDays = 30): string {
  if (!Number.isInteger(durationDays) || durationDays < 1) throw new Error('Pass duration must be a positive whole number of days.');
  const current = currentExpiry ? new Date(currentExpiry) : null;
  if (current && Number.isNaN(current.getTime())) throw new Error('Current pass expiry is invalid.');
  const base = current && current.getTime() > now.getTime() ? current : now;
  return new Date(base.getTime() + durationDays * 24 * 60 * 60 * 1000).toISOString();
}

export function netAfterPaymentFees(priceCents: number, variableFeeCents: number, fixedFeeCents = 0): number {
  if (![priceCents, variableFeeCents, fixedFeeCents].every((value) => Number.isFinite(value) && value >= 0)) {
    throw new Error('Fee values must be non-negative numbers.');
  }
  return priceCents - variableFeeCents - fixedFeeCents;
}

/** Actual merchant fees must be confirmed before this guardrail can approve live sales. */
export function meetsSeventyFivePercentNetGuardrail(priceCents: number, variableFeeCents: number, fixedFeeCents = 0): boolean {
  if (priceCents <= 0) return false;
  return netAfterPaymentFees(priceCents, variableFeeCents, fixedFeeCents) / priceCents >= 0.75;
}

export type UnitEconomicsInput = {
  salePrice: number;
  supplierCost: number;
  shippingCost: number;
  platformFee: number;
  adCost: number;
  targetMarginPercent?: number;
};

export function calculateUnitEconomics(input: UnitEconomicsInput) {
  const numeric = [input.salePrice, input.supplierCost, input.shippingCost, input.platformFee, input.adCost];
  if (numeric.some((value) => !Number.isFinite(value) || value < 0)) throw new Error('Costs and price must be non-negative numbers.');
  const target = input.targetMarginPercent ?? 30;
  if (!Number.isFinite(target) || target < 0 || target >= 100) throw new Error('Target margin must be between 0 and 99%.');
  const nonAdCosts = input.supplierCost + input.shippingCost + input.platformFee;
  const totalCost = nonAdCosts + input.adCost;
  const margin = input.salePrice - totalCost;
  const marginPercent = input.salePrice > 0 ? (margin / input.salePrice) * 100 : 0;
  const suggestedPrice = Math.ceil(((nonAdCosts + input.adCost) / (1 - target / 100)) * 100) / 100;
  return {
    nonAdCosts,
    totalCost,
    margin: Math.round(margin * 100) / 100,
    marginPercent: Math.round(marginPercent * 10) / 10,
    suggestedPrice,
    breakEvenAdCost: Math.max(0, Math.round((input.salePrice - nonAdCosts) * 100) / 100),
  };
}
