import type { SupabaseClient } from '@supabase/supabase-js';
import { SELLABLE_PRODUCT_CODES, type ProductCatalogRow } from '@/src/lib/product-catalog';
import { SANDBOX_SKU_BY_CODE } from '@/src/lib/monetization';

export const PRODUCT_CATALOG_COLUMNS = 'sku,name,credit_quantity,price,currency,active,is_sandbox,product_type,pass_type,interval_days,sort_order,catalog_status,approved_at,approved_by' as const;

/** Read-only catalog data; this never approves a product or creates a grant. */
export async function getProductCatalog(
  supabase: SupabaseClient,
  catalog: 'real' | 'sandbox' = 'real',
): Promise<ProductCatalogRow[]> {
  const sandbox = catalog === 'sandbox';
  const { data, error } = await supabase
    .from('credit_products')
    .select(PRODUCT_CATALOG_COLUMNS)
    .in('sku', sandbox ? Object.values(SANDBOX_SKU_BY_CODE) : [...SELLABLE_PRODUCT_CODES])
    .eq('is_sandbox', sandbox)
    .order('sort_order')
    .order('sku');
  if (error) throw error;
  return (data ?? []) as ProductCatalogRow[];
}

export async function getPublicProductCatalog(supabase: SupabaseClient): Promise<ProductCatalogRow[]> {
  return getProductCatalog(supabase, 'real');
}
