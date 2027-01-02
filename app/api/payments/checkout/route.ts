import { createHash, randomUUID } from 'node:crypto';
import { ApiError, apiErrorResponse } from '@/lib/api-error';
import { getRequestUser, getServerSupabase } from '@/lib/server-supabase';
import { getPaymentRuntime } from '@/lib/server/payment-providers';
import { getSiteOrigin } from '@/lib/server/payment-workflow';
import { assertPlatformPaymentControls } from '@/lib/server/payment-controls';
import { isPayPalOrderProduct } from '@/src/lib/pricing';
import { SANDBOX_SKU_BY_CODE, sandboxAnchorCode } from '@/src/lib/monetization';

const purchaseSelection = 'id,user_id,sku,amount,currency,status,provider,checkout_session_id,provider_reference_id,checkout_url';

export async function POST(request: Request) {
  try {
    const user = await getRequestUser(request);
    const runtime = getPaymentRuntime();
    const body = await request.json().catch(() => ({})) as { sku?: string; idempotencyKey?: string };
    let sku = body.sku?.trim() ?? '';
    const clientKey = body.idempotencyKey?.trim() ?? '';
    if (!sku || clientKey.length < 8 || clientKey.length > 100) {
      throw new ApiError('A product and idempotency key are required.', 400);
    }

    const supabase = getServerSupabase();
    const paidCatalog = runtime.transport === 'rest';
    if (paidCatalog && !isPayPalOrderProduct(sku)) {
      throw new ApiError('This product is not in the approved PayPal catalog.', 409);
    }
    if (!paidCatalog && !isPayPalOrderProduct(sku) && !sandboxAnchorCode(sku)) {
      throw new ApiError('This product is not in the six-product sandbox catalog.', 409);
    }
    // Public pricing uses the six real SKU codes. Mock checkout deliberately
    // uses their zero-price counterparts; existing sandbox-SKU callers still work.
    sku = !paidCatalog && isPayPalOrderProduct(sku)
      ? SANDBOX_SKU_BY_CODE[sku]
      : sku;
    const idempotencyKey = `checkout:${runtime.recordProvider}:${user.id}:${sku}:${clientKey}`;
    const { data: existing, error: existingError } = await supabase
      .from('purchases')
      .select(purchaseSelection)
      .eq('idempotency_key', idempotencyKey)
      .eq('user_id', user.id)
      .maybeSingle();
    if (existingError) throw existingError;

    let purchase = existing;
    let alreadyExists = Boolean(existing);
    if (!purchase) {
      // Only a new checkout needs the current catalog row. Existing pending
      // purchases remain recoverable if a catalog item is later deactivated.
      const { data: product, error: productError } = await supabase
        .from('credit_products')
        .select('sku,name,price,currency,is_sandbox,product_type,catalog_status,approved_at,approved_by')
        .eq('sku', sku)
        .eq('active', true)
        .eq('is_sandbox', !paidCatalog)
        .maybeSingle();
      if (productError) throw productError;
      if (!product) {
        throw new ApiError(paidCatalog
          ? 'No active positive-price product is configured for this provider.'
          : 'Sandbox product not found.', paidCatalog ? 409 : 404);
      }
      const catalogAmount = Number(product.price);
      if (paidCatalog && (!Number.isFinite(catalogAmount) || catalogAmount <= 0)) {
        throw new ApiError('PayPal products must have a positive server-side price.', 409);
      }
      const missingApproval = product.catalog_status !== 'approved'
        || !product.approved_at
        || (runtime.mode === 'live' && !product.approved_by);
      if (paidCatalog && missingApproval) {
        throw new ApiError('This paid product has not been approved for checkout.', 409);
      }
      // Existing pending purchases remain recoverable below. This check applies
      // only when a new front-end checkout is about to be created.
      await assertPlatformPaymentControls(supabase, product.product_type === 'credits');

      const requestedPurchaseId = randomUUID();
      const { data: purchaseId, error: createError } = await supabase.rpc('create_provider_checkout', {
        p_purchase_id: requestedPurchaseId,
        p_user_id: user.id,
        p_sku: sku,
        p_idempotency_key: idempotencyKey,
        p_provider: runtime.recordProvider,
        p_paid_catalog: paidCatalog,
      });
      if (createError) throw createError;
      if (!purchaseId) throw new ApiError('The checkout could not be created.', 500);
      alreadyExists = purchaseId !== requestedPurchaseId;
      const { data: createdPurchase, error: purchaseError } = await supabase
        .from('purchases')
        .select(purchaseSelection)
        .eq('id', purchaseId)
        .eq('user_id', user.id)
        .single();
      if (purchaseError) throw purchaseError;
      purchase = createdPurchase;
    }
    if (!purchase) throw new ApiError('The checkout could not be loaded.', 500);
    if (purchase.provider !== runtime.recordProvider) {
      throw new ApiError('This purchase belongs to a different payment mode.', 409);
    }
    if (purchase.status === 'paid') {
      return Response.json({ purchaseId: purchase.id, status: purchase.status, alreadyExists: true, checkoutUrl: null });
    }
    if (purchase.status !== 'pending') {
      throw new ApiError('This checkout is no longer pending. Start a new checkout.', 409);
    }

    // Use the purchase row, not a second catalog read, so a price change cannot
    // make the PayPal order differ from the amount that will be fulfilled.
    const amount = Number(purchase.amount);
    if (!Number.isFinite(amount) || amount < 0 || (paidCatalog && amount <= 0)) {
      throw new ApiError('The purchase has an invalid server-side amount.', 409);
    }
    let checkoutSessionId = purchase.checkout_session_id as string | null;
    let checkoutUrl = purchase.checkout_url as string | null;
    if (!checkoutSessionId || (runtime.transport === 'rest' && !checkoutUrl)) {
      const origin = getSiteOrigin(request, runtime.mode);
      const returnUrl = new URL('/billing', origin);
      returnUrl.searchParams.set('payment', 'return');
      returnUrl.searchParams.set('purchaseId', purchase.id);
      const cancelUrl = new URL('/billing', origin);
      cancelUrl.searchParams.set('payment', 'cancelled');
      cancelUrl.searchParams.set('purchaseId', purchase.id);
      const providerKey = createHash('sha256').update(idempotencyKey).digest('hex');
      const checkout = await runtime.provider.createCheckout({
        amount: amount.toFixed(2),
        currency: purchase.currency,
        reference: purchase.id,
        idempotencyKey: providerKey,
        returnUrl: returnUrl.toString(),
        cancelUrl: cancelUrl.toString(),
      });
      if (checkoutSessionId && checkoutSessionId !== checkout.providerReference) {
        throw new ApiError('PayPal returned a different order for the idempotency key.', 502);
      }
      const { error: attachError } = await supabase.rpc('attach_provider_checkout', {
        p_purchase_id: purchase.id,
        p_user_id: user.id,
        p_checkout_reference: checkout.providerReference,
        p_checkout_url: checkout.checkoutUrl,
      });
      if (attachError) throw attachError;
      checkoutSessionId = checkout.providerReference;
      checkoutUrl = checkout.checkoutUrl;
    }

    return Response.json({
      purchaseId: purchase.id,
      checkoutSessionId,
      checkoutUrl,
      status: purchase.status,
      provider: runtime.provider.name,
      mode: runtime.mode,
      transport: runtime.transport,
      alreadyExists,
    }, { status: alreadyExists ? 200 : 201 });
  } catch (caught) {
    return apiErrorResponse(caught);
  }
}
