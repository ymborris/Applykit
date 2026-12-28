import { apiErrorResponse } from '@/lib/api-error';
import { sandboxPaymentsEnabled } from '@/lib/payments';
import { getRequestUser, getServerSupabase } from '@/lib/server-supabase';

export async function GET(request: Request) {
  try {
    await getRequestUser(request);
    const sandbox = sandboxPaymentsEnabled();
    const { data, error } = await getServerSupabase()
      .from('credit_products')
      .select('sku,credit_quantity,price,currency,is_sandbox,product_type,pass_type,interval_days')
      .eq('active', true)
      .eq('is_sandbox', sandbox)
      .order('price');
    if (error) throw error;
    return Response.json({ products: data ?? [], mode: sandbox ? 'sandbox' : 'live' });
  } catch (caught) {
    return apiErrorResponse(caught);
  }
}
