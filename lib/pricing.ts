/**
 * Promotional discount math shared by the pricing display and the checkout
 * RPC (the RPC re-derives the same value server-side; the display never
 * invents a number the database would disagree with).
 */
export function applyDiscountPercent(price: number, percent: number): number {
  if (!Number.isFinite(price) || price < 0) return price;
  const safe = Number.isFinite(percent) && percent > 0 && percent <= 50 && percent === Math.floor(percent) ? percent : 0;
  if (!safe) return price;
  return Math.max(0.01, Math.round(price * (100 - safe) / 100 * 100) / 100);
}
