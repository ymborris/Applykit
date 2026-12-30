/**
 * ApplyKit pricing source of truth for server-side validation and migration
 * tooling. The four PayPal order rows below are approved for sandbox checkout
 * only. Live checkout still requires a database approved_by identity and an
 * explicit live-provider opt-in; importing this module never enables live
 * payments by itself.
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

export const PAYPAL_ORDER_PRODUCT_CODES = [
  'credits_single',
  'credits_starter',
  'credits_creator',
  'job_search_pass_30d',
] as const;

export type PayPalOrderProductCode = typeof PAYPAL_ORDER_PRODUCT_CODES[number];

export function isPayPalOrderProduct(code: string): code is PayPalOrderProductCode {
  return (PAYPAL_ORDER_PRODUCT_CODES as readonly string[]).includes(code);
}

export const PRICING_PRODUCTS: readonly PricingProduct[] = [
  // Approved for PayPal sandbox one-time orders; live mode remains separately gated.
  { code: 'credits_single', name: 'Single credit', price_cents: 299, credits: 1, duration_days: null, active: true, sort_order: 10, currency: 'USD', product_type: 'credits', pass_type: null, is_sandbox: false, catalogStatus: 'approved', providerPriceId: null },
  { code: 'credits_starter', name: 'Starter credit pack', price_cents: 499, credits: 5, duration_days: null, active: true, sort_order: 20, currency: 'USD', product_type: 'credits', pass_type: null, is_sandbox: false, catalogStatus: 'approved', providerPriceId: null },
  { code: 'credits_creator', name: 'Creator credit pack', price_cents: 1499, credits: 20, duration_days: null, active: true, sort_order: 30, currency: 'USD', product_type: 'credits', pass_type: null, is_sandbox: false, catalogStatus: 'approved', providerPriceId: null },
  { code: 'job_search_pass_30d', name: 'Job Search Pass — 30 days', price_cents: 799, credits: 0, duration_days: 30, active: true, sort_order: 40, currency: 'USD', product_type: 'entitlement', pass_type: 'job-search-pass', is_sandbox: false, catalogStatus: 'approved', providerPriceId: null },
  // Inactive anchors only. They must not be exposed for checkout yet.
  { code: 'pdf_image_plus_monthly', name: 'PDF/Image Plus — monthly anchor', price_cents: 499, credits: 0, duration_days: 30, active: false, sort_order: 90, currency: 'USD', product_type: 'entitlement', pass_type: 'pdf-image-plus', is_sandbox: false, catalogStatus: 'price_anchor', providerPriceId: null },
  { code: 'pdf_image_plus_yearly', name: 'PDF/Image Plus — yearly anchor', price_cents: 3900, credits: 0, duration_days: 365, active: false, sort_order: 91, currency: 'USD', product_type: 'entitlement', pass_type: 'pdf-image-plus', is_sandbox: false, catalogStatus: 'price_anchor', providerPriceId: null },
  { code: 'seller_pro_monthly', name: 'Seller Pro — monthly anchor', price_cents: 1299, credits: 0, duration_days: 30, active: false, sort_order: 92, currency: 'USD', product_type: 'entitlement', pass_type: 'seller-pro', is_sandbox: false, catalogStatus: 'price_anchor', providerPriceId: null },
  { code: 'seller_pro_yearly', name: 'Seller Pro — yearly anchor', price_cents: 9900, credits: 0, duration_days: 365, active: false, sort_order: 93, currency: 'USD', product_type: 'entitlement', pass_type: 'seller-pro', is_sandbox: false, catalogStatus: 'price_anchor', providerPriceId: null },
  // Future Student Pass anchor only. It has no checkout, entitlement, or pass
  // coverage until a separate approved activation and measured-cost launch.
  { code: 'student_pass_90d', name: 'Student Pass — 90 days anchor', price_cents: 1499, credits: 0, duration_days: 90, active: false, sort_order: 94, currency: 'USD', product_type: 'entitlement', pass_type: 'student-pass', is_sandbox: false, catalogStatus: 'price_anchor', providerPriceId: null },
  // The v3 brief names this anchor but does not supply a price. Keep it at
  // zero and inactive rather than inventing a live price or checkout product.
  { code: 'all_access_pass_90d', name: 'General / All Access — 90 days anchor (price not approved)', price_cents: 0, credits: 0, duration_days: 90, active: false, sort_order: 95, currency: 'USD', product_type: 'entitlement', pass_type: 'general-pass', is_sandbox: false, catalogStatus: 'price_anchor', providerPriceId: null },
] as const;

export function getPricingProduct(code: string): PricingProduct | undefined {
  return PRICING_PRODUCTS.find((product) => product.code === code);
}

/** Inactive anchors only; these rows are not checkout products. */
export function proposedPricingProducts(): PricingProduct[] {
  return PRICING_PRODUCTS.filter((product) => product.catalogStatus === 'price_anchor');
}

/** Rows approved for the current PayPal sandbox catalog. Live mode has an additional DB approval gate. */
export function activePricingProducts(): PricingProduct[] {
  return PRICING_PRODUCTS.filter((product) => product.active && product.catalogStatus === 'approved');
}

/** The current sandbox-first catalog; live checkout still requires approved_by in the database. */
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

/** Confirmed OCR/DOCX tariff: one credit per 10-page block, charged upfront. */
export const OCR_EXPORT_CREDIT_COST = 1;
export const OCR_PAGE_BLOCK_SIZE = 10;

/**
 * Calculate the upfront charge from the actual reviewed page count. The download
 * route still sends the page count to the database, which independently computes
 * the charge; no browser-supplied credit total is trusted.
 */
export function ocrCreditsForPageCount(pageCount: number): number {
  if (!Number.isInteger(pageCount) || pageCount < 1) throw new Error('Page count must be a positive whole number.');
  return Math.ceil(pageCount / OCR_PAGE_BLOCK_SIZE);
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
