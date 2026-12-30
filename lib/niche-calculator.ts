export type MarginInput = {
  supplierCost: number;
  shipping: number;
  platformFeePercent: number;
  otherVariableCosts: number;
  fixedCosts: number;
  targetMarginPercent: number;
  price: number;
};

export type MarginResult = {
  variableCostAtPrice: number;
  contributionPerUnit: number;
  marginPercent: number;
  suggestedPrice: number;
  breakEvenUnits: number | null;
};

export class MarginInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MarginInputError';
  }
}

function nonNegative(value: number, label: string) {
  if (!Number.isFinite(value) || value < 0) throw new MarginInputError(`${label} must be a non-negative number.`);
}

/**
 * User-input-only unit economics. No supplier price, fee, or demand assumption
 * is embedded in ApplyKit; every number comes from the seller's worksheet.
 */
export function calculateMargin(input: MarginInput): MarginResult {
  nonNegative(input.supplierCost, 'Supplier cost');
  nonNegative(input.shipping, 'Shipping');
  nonNegative(input.otherVariableCosts, 'Other variable costs');
  nonNegative(input.fixedCosts, 'Fixed costs');
  nonNegative(input.price, 'Price');
  if (!Number.isFinite(input.platformFeePercent) || input.platformFeePercent < 0 || input.platformFeePercent > 100) {
    throw new MarginInputError('Platform fee must be between 0 and 100 percent.');
  }
  if (!Number.isFinite(input.targetMarginPercent) || input.targetMarginPercent < 0 || input.targetMarginPercent >= 100) {
    throw new MarginInputError('Target margin must be between 0 and less than 100 percent.');
  }
  const feeAtPrice = input.price * input.platformFeePercent / 100;
  const variableCostAtPrice = input.supplierCost + input.shipping + input.otherVariableCosts + feeAtPrice;
  const contributionPerUnit = input.price - variableCostAtPrice;
  const marginPercent = input.price > 0 ? contributionPerUnit / input.price * 100 : 0;
  const feeAdjustedBase = input.supplierCost + input.shipping + input.otherVariableCosts;
  const denominator = 1 - input.platformFeePercent / 100 - input.targetMarginPercent / 100;
  const suggestedPrice = denominator > 0 ? feeAdjustedBase / denominator : Number.POSITIVE_INFINITY;
  const breakEvenUnits = contributionPerUnit > 0 ? input.fixedCosts / contributionPerUnit : null;
  return {
    variableCostAtPrice,
    contributionPerUnit,
    marginPercent,
    suggestedPrice: Number.isFinite(suggestedPrice) ? suggestedPrice : 0,
    breakEvenUnits: breakEvenUnits === null ? null : Math.ceil(breakEvenUnits),
  };
}

export type CurrencyCode = 'USD' | 'XAF' | 'EUR' | 'GBP';

export function formatMoney(value: number, currency: CurrencyCode = 'USD') {
  return new Intl.NumberFormat('en', { style: 'currency', currency }).format(value);
}
