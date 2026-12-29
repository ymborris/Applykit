import { apiErrorResponse } from '@/lib/api-error';
import { getRequestUser, getServerSupabase } from '@/lib/server-supabase';
import { getPaymentRuntime } from '@/lib/server/payment-providers';

export async function GET(request: Request) {
  try {
    await getRequestUser(request);
    const runtime = getPaymentRuntime();
    // REST PayPal uses the positive-price provider catalog. Mock transports use
    // the existing zero-price sandbox catalog and never make a network request.
    const paidCatalog = runtime.transport === 'rest';
    let productsQuery = getServerSupabase()
      .from('credit_products')
      .select('sku,name,credit_quantity,price,currency,is_sandbox,product_type,pass_type,interval_days,sort_order,catalog_status')
      .eq('active', true)
      .eq('is_sandbox', !paidCatalog);
    if (paidCatalog) {
      productsQuery = productsQuery
        .gt('price', 0)
        .eq('catalog_status', 'approved')
        .not('approved_at', 'is', null)
        .not('approved_by', 'is', null);
    }
    const { data, error } = await productsQuery.order('price');
    if (error) throw error;
    return Response.json({
      products: data ?? [],
      mode: runtime.mode,
      provider: runtime.provider.name,
      transport: runtime.transport,
    });
  } catch (caught) {
    return apiErrorResponse(caught);
  }
}
