import { apiErrorResponse } from '@/lib/api-error';
import { getRequestUser, getServerSupabase } from '@/lib/server-supabase';
import { getPaymentRuntime } from '@/lib/server/payment-providers';
import { getPlatformPaymentControls } from '@/lib/server/payment-controls';
import { PAYPAL_ORDER_PRODUCT_CODES } from '@/src/lib/pricing';
import { SANDBOX_SKU_BY_CODE } from '@/src/lib/monetization';

export async function GET(request: Request) {
  try {
    await getRequestUser(request);
    const runtime = getPaymentRuntime();
    const supabase = getServerSupabase();
    const controls = await getPlatformPaymentControls(supabase);
    // REST PayPal uses the positive-price provider catalog. Mock transports use
    // the existing zero-price sandbox catalog and never make a network request.
    const paidCatalog = runtime.transport === 'rest';
    let productsQuery = supabase
      .from('credit_products')
      .select('sku,name,credit_quantity,price,currency,is_sandbox,product_type,pass_type,interval_days,sort_order,catalog_status')
      .eq('active', true)
      .eq('is_sandbox', !paidCatalog);
    if (paidCatalog) {
      productsQuery = productsQuery
        .in('sku', [...PAYPAL_ORDER_PRODUCT_CODES])
        .gt('price', 0)
        .eq('catalog_status', 'approved')
        .not('approved_at', 'is', null);
    } else {
      // Mock sandbox exposes exactly the six zero-price counterparts, never
      // legacy sandbox rows or positive-price products awaiting approval.
      productsQuery = productsQuery
        .in('sku', Object.values(SANDBOX_SKU_BY_CODE))
        .eq('price', 0);
    }
    if (paidCatalog) {
      // Sandbox approval does not invent an auth-user ID. Live checkout remains
      // locked until the signed-in owner records a real approval identity.
      if (runtime.mode === 'live') {
        productsQuery = productsQuery.not('approved_by', 'is', null);
      }
    }
    const { data, error } = await productsQuery.order('sort_order').order('price');
    if (error) throw error;
    const products = (data ?? []).filter((product) => (
      controls.front_end_payments_enabled
      && (controls.credits_enabled || product.product_type !== 'credits')
    ));
    const notice = !controls.front_end_payments_enabled
      ? 'Front-end payments are disabled by the ApplyKit owner. Existing purchases can still be reconciled.'
      : !controls.credits_enabled
        ? 'Credit purchases are disabled by the ApplyKit owner. Available passes remain visible.'
        : null;
    return Response.json({
      products,
      mode: runtime.mode,
      provider: runtime.provider.name,
      transport: runtime.transport,
      paymentDisabled: !controls.front_end_payments_enabled,
      creditsDisabled: !controls.credits_enabled,
      ...(notice ? { notice } : {}),
    });
  } catch (caught) {
    return apiErrorResponse(caught);
  }
}
