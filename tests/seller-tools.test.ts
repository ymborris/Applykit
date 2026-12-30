import { describe, expect, it } from 'vitest';
import {
  analyzeListingText,
  calculateSellerEconomics,
  experimentToCsv,
  reviewInsights,
  validateExperimentVariant,
} from '@/lib/seller-tools';

describe('Seller additions', () => {
  it('calculates merchant-supplied fees without inventing demand', () => {
    const result = calculateSellerEconomics({
      salePrice: 100, listingFee: 0.20, transactionFeePercent: 6.5,
      processingFeePercent: 3, processingFixedFee: 0.25, shippingCost: 10,
      supplierCost: 20, advertisingCost: 5, fixedCost: 50,
    });
    expect(result.totalVariableCost).toBe(44.95);
    expect(result.profitPerUnit).toBe(55.05);
    expect(result.netAfterFixedCost).toBe(5.05);
    expect(result.breakEvenUnits).toBe(1);
    expect(result.breakEvenSalePrice).toBe(39.17);
  });

  it('does not invent a break-even price when percentage fees consume revenue', () => {
    const result = calculateSellerEconomics({
      salePrice: 100, listingFee: 0, transactionFeePercent: 60,
      processingFeePercent: 40, processingFixedFee: 0, shippingCost: 0,
      supplierCost: 0, advertisingCost: 0,
    });
    expect(result.breakEvenSalePrice).toBeNull();
    expect(result.profitPerUnit).toBe(0);
  });

  it('audits only the pasted listing and counts pasted review phrases', () => {
    const audit = analyzeListingText('Cotton cotton tote for daily use', 'cotton linen');
    expect(audit.wordCount).toBeGreaterThan(0);
    expect(audit.duplicateTerms).toContain('cotton');
    expect(audit.missingThemes).toContain('linen');
    expect(audit.disclaimer).toContain('Not search volume');
    const reviews = reviewInsights('Review 1\n\nVery good quality\n\nReview 2\n\nVery good quality');
    expect(reviews.reviewCount).toBe(2);
    expect(reviews.phrases).toContainEqual({ phrase: 'very good', count: 2 });
  });

  it('validates experiment dates and neutralizes spreadsheet formulas', () => {
    const variant = {
      id: 'variant-1', name: '=HYPERLINK("bad")', title: 'Title', price: 10,
      imageNote: '', startedAt: '2026-12-01', endedAt: null, metrics: { views: 2 },
    };
    expect(validateExperimentVariant(variant)).toBe(variant);
    expect(experimentToCsv([variant])).toContain("'=HYPERLINK");
    expect(experimentToCsv([{ ...variant, name: '  =1+1' }])).toContain("'  =1+1");
    expect(() => validateExperimentVariant({ ...variant, startedAt: '2026-12-02', endedAt: '2026-12-01' })).toThrow('before');
  });
});
