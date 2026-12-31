import type { Metadata } from 'next';
import Link from 'next/link';
import { ToolShell } from '@/components/tool-shell';
import { PricingClient } from '@/components/pricing-client';
import { getProductCatalog } from '@/lib/server/product-catalog';
import { getServerSupabase } from '@/lib/server-supabase';
import { getPaymentRuntime } from '@/lib/server/payment-providers';
import { applyDiscountPercent } from '@/lib/pricing';
import { getActiveBanner, getActiveDiscountPercent } from '@/lib/server/promotions';
import { PAYPAL_ORDER_PRODUCT_CODES } from '@/src/lib/pricing';
import { SANDBOX_SKU_BY_CODE } from '@/src/lib/monetization';
import {
  hasFounderApproval,
  isProductBuyable,
  isRealSellableProduct,
  isSandboxMockProduct,
  productDisplayName,
  type ProductCatalogRow,
} from '@/src/lib/product-catalog';

export const metadata: Metadata = {
  title: 'Pricing',
  description: 'Six one-time ApplyKit products, with database-backed prices and server-verified checkout.',
};

export const dynamic = 'force-dynamic';

function money(value: number | string | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return 'Unavailable';
  return `$${Number(value).toFixed(2)}`;
}

export default async function PricingPage() {
  let realRows: ProductCatalogRow[] = [];
  let sandboxRows: ProductCatalogRow[] = [];
  let controls: { front_end_payments_enabled: boolean; credits_enabled: boolean } | null = null;
  let runtime: ReturnType<typeof getPaymentRuntime> | null = null;
  let loadError = '';

  try {
    const supabase = getServerSupabase();
    const [realResult, sandboxResult, controlResult] = await Promise.all([
      getProductCatalog(supabase, 'real'),
      getProductCatalog(supabase, 'sandbox'),
      supabase.from('admin_platform_controls').select('front_end_payments_enabled,credits_enabled').eq('id', true).maybeSingle(),
    ]);
    realRows = realResult;
    sandboxRows = sandboxResult;
    controls = controlResult.error ? null : controlResult.data;
  } catch (caught) {
    // Supabase/PostgREST errors are plain objects, not Error instances; surface
    // their (value-free) message so config/auth failures are diagnosable
    // instead of looking identical to missing catalog rows.
    const objectMessage = caught && typeof caught === 'object' && 'message' in caught
      && typeof (caught as { message: unknown }).message === 'string'
      ? (caught as { message: string }).message
      : '';
    loadError = caught instanceof Error ? caught.message : objectMessage || 'The product catalog is unavailable.';
  }
  try { runtime = getPaymentRuntime(); } catch { runtime = null; }
  const [discount, activeBanner] = await Promise.all([getActiveDiscountPercent(), getActiveBanner()]);

  const realBySku = new Map(realRows.map((product) => [product.sku, product]));
  const sandboxBySku = new Map(sandboxRows.map((product) => [product.sku, product]));
  const mock = runtime?.transport === 'mock';
  const restPayPal = runtime?.transport === 'rest';
  const configured = Boolean(runtime) && (mock || restPayPal);
  const cards = PAYPAL_ORDER_PRODUCT_CODES.map((sku) => {
    const real = realBySku.get(sku) ?? null;
    const sandbox = sandboxBySku.get(SANDBOX_SKU_BY_CODE[sku]) ?? null;
    const display = real ?? (mock ? sandbox : null);
    const realUsable = real ? isRealSellableProduct(real) : false;
    const approved = real ? hasFounderApproval(real) : false;
    const sandboxUsable = sandbox ? isSandboxMockProduct(sandbox) : false;
    const controlsAllow = Boolean(controls?.front_end_payments_enabled) && (display?.product_type !== 'credits' || Boolean(controls?.credits_enabled));
    const buyable = Boolean(display && controlsAllow && configured && ((restPayPal && realUsable && approved && isProductBuyable(real!, controls)) || (mock && sandboxUsable)));
    let reason = '';
    if (!display) reason = 'Database catalog row missing';
    else if (!configured) reason = 'Checkout is not configured';
    else if (!controlsAllow) reason = 'Payments or credit purchases are disabled';
    else if (restPayPal && (!realUsable || !approved || !isProductBuyable(real!, controls))) reason = 'Real product is not active and founder-approved';
    else if (mock && !sandboxUsable) reason = 'Sandbox counterpart is not available';
    return { sku, real, sandbox, display, realUsable, approved, buyable, reason, mock };
  });

  return <ToolShell icon="credits" eyebrow="PRICING / ONE-TIME PRODUCTS" title="Simple, transparent pricing" description="Choose credits or a fixed-term pass once. Public prices and checkout both come from ApplyKit’s database catalog; no subscription or auto-renew is created.">
    {loadError ? <div className="notice notice-warning pricing-notice"><strong>Catalog unavailable</strong><p className="small">{loadError} Buy actions remain disabled until the server catalog and payment controls are configured.</p></div> : null}
    {discount > 0 ? <div className="notice notice-success pricing-notice"><strong>Promotion active — {discount}% off applied automatically at checkout</strong><p className="small">{activeBanner || 'The discounted amount below is exactly what PayPal charges; no code needed.'}</p></div> : null}
    {activeBanner && discount === 0 ? <div className="notice notice-secondary pricing-notice"><strong>{activeBanner}</strong></div> : null}
    <div className="notice notice-secondary pricing-notice"><strong>Six real one-time products</strong><p className="small">Real PayPal checkout requires an active, positive-price, founder-approved database row and server-side order verification. The separate zero-price mock catalog is only an explicit sandbox exception; it never represents a real charge.</p></div>
    <div className="grid-3 pricing-product-grid">{cards.map((card) => {
      const product = card.display;
      const showRealPrice = card.realUsable && (card.real?.price !== undefined);
      const basePrice = showRealPrice ? card.real!.price : card.mock && card.sandbox ? 0 : product?.price;
      const price = basePrice === null || basePrice === undefined ? basePrice : applyDiscountPercent(Number(basePrice), discount);
      return <article className="card pricing-product" key={card.sku} data-product-sku={card.sku}>
        <span className={`pill ${card.buyable ? 'pill-success' : 'pill-pending'}`}>{card.mock ? 'SANDBOX TEST' : card.realUsable ? 'REAL PRODUCT' : 'CATALOG UNAVAILABLE'}</span>
        <h3>{product ? productDisplayName(product) : card.sku}</h3>
        <strong className="pricing-price">{price === null || price === undefined ? 'Unavailable' : money(price)}{discount > 0 && basePrice ? <span className="pricing-original-price"> <s>{money(Number(basePrice))}</s></span> : null}</strong>
        <p className="small">{product?.product_type === 'credits' ? `${product.credit_quantity} credit${product.credit_quantity === 1 ? '' : 's'} · no expiry` : product ? `${product.interval_days ?? '—'}-day pass · no auto-renew` : 'Product terms are not configured'}</p>
        <p className="small muted">{card.mock ? `Sandbox test only${showRealPrice ? ` · real catalog price ${money(card.real!.price)}` : ''}` : card.approved ? 'Founder approval recorded' : 'Not publicly purchasable until approved'}</p>
        <PricingClient sku={card.sku} enabled={card.buyable} mode={card.mock ? 'sandbox' : 'paypal'} reason={card.reason} />
      </article>;
    })}</div>
    <section className="card pricing-section"><h2>How checkout stays verifiable</h2><ol className="pricing-steps"><li>Guests are sent to sign in before checkout.</li><li>Signed-in users receive the provider approval URL returned by the server when PayPal REST is configured.</li><li>The server reloads the active product price, checks approval and platform controls, and verifies capture before granting credits or access.</li><li>Mock sandbox purchases remain separate, zero-price test records and are never presented as live PayPal orders.</li></ol><div className="form-actions"><Link className="button button-secondary" href="/billing">Open Billing &amp; credits</Link></div></section>
  </ToolShell>;
}
