import { describe, expect, it } from 'vitest';
import {
  activePricingProducts,
  approvedPricingProducts,
  calculateUnitEconomics,
  extendedJobSearchPassExpiry,
  getPricingProduct,
  isJobSearchPassActive,
  meetsSeventyFivePercentNetGuardrail,
  ocrCreditsForPageCount,
  OCR_EXPORT_CREDIT_COST,
  orderProductSnapshot,
  proposedPricingProducts,
  PRICING_PRODUCTS,
  usdFromCents,
} from '@/src/lib/pricing';

describe('ApplyKit pricing v2', () => {
  it('keeps every price anchor proposed and none active before catalog approval', () => {
    expect(proposedPricingProducts().map((product) => product.code)).toEqual([
      'credits_single', 'credits_starter', 'credits_creator', 'job_search_pass_30d',
      'pdf_image_plus_monthly', 'pdf_image_plus_yearly', 'seller_pro_monthly', 'seller_pro_yearly',
    ]);
    expect(activePricingProducts()).toEqual([]);
    expect(PRICING_PRODUCTS.every((product) => !product.active)).toBe(true);
    expect(usdFromCents(299)).toBe('2.99');
  });

  it('keeps price anchors out of the approved live catalog and snapshots order terms', () => {
    expect(approvedPricingProducts()).toEqual([]);
    expect(PRICING_PRODUCTS.every((product) => product.catalogStatus === 'price_anchor')).toBe(true);
    expect(orderProductSnapshot(getPricingProduct('credits_starter')!)).toMatchObject({
      sku: 'credits_starter',
      credit_quantity: 5,
      price: 4.99,
      currency: 'USD',
    });
  });

  it('keeps page-based OCR pricing as a proposal and tests pass stacking/expiry', () => {
    expect(OCR_EXPORT_CREDIT_COST).toBe(1);
    expect([1, 10, 11, 20, 21].map(ocrCreditsForPageCount)).toEqual([1, 1, 2, 2, 3]);
    expect(() => ocrCreditsForPageCount(0)).toThrow('positive');
    const now = new Date('2026-12-01T00:00:00Z');
    expect(extendedJobSearchPassExpiry(null, now)).toBe('2026-12-31T00:00:00.000Z');
    expect(extendedJobSearchPassExpiry('2026-12-20T00:00:00Z', now)).toBe('2027-01-19T00:00:00.000Z');
    expect(isJobSearchPassActive({ product_pass_type: 'job-search-pass', status: 'active', ends_at: '2026-12-20T00:00:00Z' }, now)).toBe(true);
    expect(isJobSearchPassActive({ product_pass_type: 'job-search-pass', status: 'active', ends_at: '2026-11-20T00:00:00Z' }, now)).toBe(false);
  });

  it('checks fee margin and calculates transparent unit economics', () => {
    expect(meetsSeventyFivePercentNetGuardrail(499, 20, 30)).toBe(true);
    expect(meetsSeventyFivePercentNetGuardrail(299, 100, 30)).toBe(false);
    const result = calculateUnitEconomics({ salePrice: 20, supplierCost: 5, shippingCost: 3, platformFee: 2, adCost: 4 });
    expect(result.margin).toBe(6);
    expect(result.breakEvenAdCost).toBe(10);
    expect(result.suggestedPrice).toBe(20);
    expect(calculateUnitEconomics({ salePrice: 20, supplierCost: 5, shippingCost: 3, platformFee: 2, adCost: 4, targetMarginPercent: 40 }).suggestedPrice).toBeGreaterThan(20);
  });
});
