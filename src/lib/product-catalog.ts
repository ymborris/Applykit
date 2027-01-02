import { isPayPalOrderProduct, PAYPAL_ORDER_PRODUCT_CODES } from '@/src/lib/pricing';
import { SANDBOX_SKU_BY_CODE } from '@/src/lib/monetization';

export type ProductCatalogRow = {
  sku: string;
  name: string | null;
  credit_quantity: number;
  price: number | string;
  currency: string;
  active: boolean;
  is_sandbox: boolean;
  product_type: 'credits' | 'entitlement';
  pass_type: string | null;
  interval_days: number | null;
  sort_order: number;
  catalog_status: string;
  approved_at: string | null;
  approved_by: string | null;
};

export type CatalogControls = {
  front_end_payments_enabled: boolean;
  credits_enabled: boolean;
} | null;

export const SELLABLE_PRODUCT_CODES = PAYPAL_ORDER_PRODUCT_CODES;

/** Approval is one synchronized decision for public pricing and checkout. */
export function hasFounderApproval(product: Pick<ProductCatalogRow, 'active' | 'catalog_status' | 'approved_at' | 'approved_by'>): boolean {
  return product.active === true
    && product.catalog_status === 'approved'
    && typeof product.approved_at === 'string' && product.approved_at.length > 0
    && typeof product.approved_by === 'string' && product.approved_by.length > 0;
}

export function isRealSellableProduct(product: Pick<ProductCatalogRow, 'sku' | 'price' | 'is_sandbox'>): boolean {
  return isPayPalOrderProduct(product.sku)
    && product.is_sandbox === false
    && Number.isFinite(Number(product.price)) && Number(product.price) > 0;
}

export function isProductBuyable(product: ProductCatalogRow, controls: CatalogControls): boolean {
  if (!controls?.front_end_payments_enabled) return false;
  if (product.product_type === 'credits' && !controls.credits_enabled) return false;
  return isRealSellableProduct(product) && hasFounderApproval(product);
}

/** The only zero-price exception is the explicit six-SKU mock catalog. */
export function isSandboxMockProduct(product: Pick<ProductCatalogRow, 'sku' | 'price' | 'active' | 'is_sandbox'>): boolean {
  return product.active === true && product.is_sandbox === true && Number(product.price) === 0
    && (Object.values(SANDBOX_SKU_BY_CODE) as string[]).includes(product.sku);
}

export function productDisplayName(product: Pick<ProductCatalogRow, 'sku' | 'name'>): string {
  return product.name?.trim() || product.sku;
}
