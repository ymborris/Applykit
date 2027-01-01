'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { SupabaseAuth } from '@/components/supabase-auth';
import { useSupabaseSession } from '@/lib/use-supabase-session';
import { sandboxDisplayPriceCents } from '@/src/lib/monetization';

type Product = {
  sku: string;
  name?: string;
  credit_quantity: number;
  price: number | string;
  currency: string;
  is_sandbox: boolean;
  product_type: 'credits' | 'entitlement';
  pass_type: string | null;
  interval_days: number | null;
};

type Purchase = {
  id: string;
  sku: string | null;
  amount: number | string;
  currency: string;
  status: string;
  provider: string | null;
  checkout_url: string | null;
  provider_capture_id: string | null;
  created_at: string;
};

type Entitlement = {
  id: string;
  product_pass_type: string;
  starts_at: string;
  ends_at: string | null;
  status: string;
};

type Subscription = {
  id: string;
  provider: string;
  provider_subscription_id: string;
  pass_type: string | null;
  status: string;
  current_period_start: string | null;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
};

type PaymentMode = 'sandbox' | 'live';
type PaymentProvider = 'sandbox' | 'paypal';
type PaymentTransport = 'mock' | 'rest';
type ApiResult = {
  error?: string;
  checkoutUrl?: string;
  status?: string;
  alreadyPaid?: boolean;
  mock?: boolean;
  reconciliation?: string;
};

function formatDate(value: string | null) {
  return value ? new Date(value).toLocaleString() : '—';
}

function formatAmount(value: number | string, currency: string) {
  return `${Number(value).toFixed(2)} ${currency.toUpperCase()}`;
}

function productName(product: Product) {
  if (product.name) return product.name;
  if (product.product_type === 'entitlement') {
    if (product.pass_type === 'seller-pro') return 'Seller Pro';
    if (product.pass_type === 'pdf-image-plus') return 'PDF/Image Plus';
    if (product.pass_type === 'student-pass') return 'Student Pass';
    if (product.pass_type === 'general-pass') return 'General / All Access';
    return 'Job-Search Pass';
  }
  return product.sku;
}

function productPrice(product: Product) {
  const previewPrice = product.is_sandbox ? sandboxDisplayPriceCents(product.sku) : 0;
  if (previewPrice > 0) return `${formatAmount(previewPrice / 100, product.currency)} preview · $0.00 sandbox`;
  return formatAmount(product.price, product.currency);
}

function productScope(product: Product) {
  if (product.pass_type === 'seller-pro') return 'Niche reports, Seller listing/mockup packs, and expanded Brand Kit · future live product';
  if (product.pass_type === 'job-search-pass') return 'Passport, CV/cover/bundle, OCR DOCX, Edit PDF, advanced grammar, individual AI background, and Translate within caps · fixed 30-day pass · no auto-renew';
  if (product.pass_type === 'pdf-image-plus') return 'Pricing anchor only · no confirmed export scope';
  if (product.pass_type === 'student-pass') return '90-day Student Pass · fixed term · no auto-renew · approval required before checkout';
  if (product.pass_type === 'general-pass') return '90-day General / All Access Pass · fixed term · no auto-renew · approval required before checkout';
  return 'Credits work on any paid output and never expire';
}

export function BillingPanel() {
  const { client, session, checked } = useSupabaseSession();
  const [products, setProducts] = useState<Product[]>([]);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [entitlements, setEntitlements] = useState<Entitlement[]>([]);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [balance, setBalance] = useState<number | null>(null);
  const [paymentMode, setPaymentMode] = useState<PaymentMode | null>(null);
  const [paymentProvider, setPaymentProvider] = useState<PaymentProvider | null>(null);
  const [paymentTransport, setPaymentTransport] = useState<PaymentTransport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [paymentError, setPaymentError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const checkoutKeys = useRef<Record<string, string>>({});
  const returnHandled = useRef(false);

  const currentProviderRecord = paymentProvider === 'paypal'
    ? `paypal:${paymentMode || 'sandbox'}`
    : 'sandbox';
  const mockSandbox = paymentMode === 'sandbox' && paymentTransport === 'mock';
  const payPalRest = paymentProvider === 'paypal' && paymentTransport === 'rest';

  useEffect(() => {
    if (!client || !session) {
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    setError('');

    async function load() {
      if (!client || !session) return;
      try {
        const [purchaseResult, entitlementResult, subscriptionResult, balanceResult] = await Promise.all([
          client.from('purchases').select('id,sku,amount,currency,status,provider,checkout_url,provider_capture_id,created_at').eq('user_id', session.user.id).order('created_at', { ascending: false }).limit(50),
          client.from('entitlements').select('id,product_pass_type,starts_at,ends_at,status').eq('user_id', session.user.id).order('starts_at', { ascending: false }).limit(50),
          client.from('subscriptions').select('id,provider,provider_subscription_id,pass_type,status,current_period_start,current_period_end,cancel_at_period_end').eq('user_id', session.user.id).order('created_at', { ascending: false }).limit(50),
          client.from('credit_balances').select('current_balance').eq('user_id', session.user.id).maybeSingle(),
        ]);
        if (purchaseResult.error) throw purchaseResult.error;
        if (entitlementResult.error) throw entitlementResult.error;
        if (subscriptionResult.error) throw subscriptionResult.error;
        if (balanceResult.error) throw balanceResult.error;

        let nextProducts: Product[] = [];
        let nextPaymentError = '';
        let nextMode: PaymentMode | null = null;
        let nextProvider: PaymentProvider | null = null;
        let nextTransport: PaymentTransport | null = null;
        try {
          const response = await fetch('/api/payments/products', {
            headers: { Authorization: `Bearer ${session.access_token}` },
          });
          const body = await response.json() as {
            products?: Product[];
            mode?: PaymentMode;
            provider?: PaymentProvider;
    transport?: PaymentTransport;
    notice?: string;
    error?: string;
  };
          if (!response.ok) throw new Error(body.error ?? 'Products could not be loaded.');
          nextProducts = body.products ?? [];
          if (body.notice) nextPaymentError = body.notice;
          nextMode = body.mode ?? null;
          nextProvider = body.provider ?? null;
          nextTransport = body.transport ?? null;
        } catch (caught) {
          nextPaymentError = caught instanceof Error ? caught.message : 'Payment products could not be loaded.';
        }
        if (!active) return;
        setPurchases((purchaseResult.data ?? []) as Purchase[]);
        setEntitlements((entitlementResult.data ?? []) as Entitlement[]);
        setSubscriptions((subscriptionResult.data ?? []) as Subscription[]);
        setBalance(balanceResult.data?.current_balance ?? null);
        setProducts(nextProducts);
        setPaymentMode(nextMode);
        setPaymentProvider(nextProvider);
        setPaymentTransport(nextTransport);
        setPaymentError(nextPaymentError);
      } catch (caught) {
        if (active) setError(caught instanceof Error ? caught.message : 'Billing details could not be loaded.');
      } finally {
        if (active) setLoading(false);
      }
    }

    load();
    return () => { active = false; };
  }, [client, session, refreshKey]);

  useEffect(() => {
    for (const sku of Object.keys(checkoutKeys.current)) {
      const pending = purchases.some((purchase) => purchase.sku === sku && purchase.status === 'pending' && purchase.provider === currentProviderRecord);
      const known = purchases.some((purchase) => purchase.sku === sku && purchase.provider === currentProviderRecord);
      if (known && !pending) delete checkoutKeys.current[sku];
    }
  }, [purchases, currentProviderRecord]);

  async function apiAction(path: string, body: Record<string, string>, busyKey: string, success: string): Promise<ApiResult | null> {
    if (!session) return null;
    setBusy(busyKey); setError(''); setPaymentError(''); setNotice('');
    try {
      const response = await fetch(path, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${session.access_token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      });
      const result = await response.json().catch(() => ({})) as ApiResult;
      if (!response.ok) throw new Error(result.error ?? 'The payment request failed.');
      setNotice(result?.reconciliation === 'webhook_required'
        ? 'Provider action recorded. ApplyKit will update the purchase when the signed webhook arrives.'
        : success);
      setRefreshKey((key) => key + 1);
      return result;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The payment request failed.');
      return null;
    } finally {
      setBusy('');
    }
  }

  // "Complete payment" on a pending PayPal purchase means: finish the
  // approval the buyer started. If PayPal's approval link is stored, resume
  // it (a capture attempt before approval is always rejected with
  // ORDER_NOT_APPROVED). Only when no link exists do we ask the server to
  // process the return directly.
  function completePayPalPurchase(purchase: Purchase) {
    if (purchase.checkout_url) {
      setNotice('Opening PayPal to approve your payment…');
      window.location.assign(purchase.checkout_url);
      return;
    }
    void resumePayPalCapture(purchase.id);
  }

  async function resumePayPalCapture(purchaseId: string) {
    const result = await apiAction(
      '/api/payments/paypal/capture',
      { purchaseId },
      `capture:${purchaseId}`,
      'PayPal return processed. Refreshing purchase status…',
    );
    if (result?.status === 'pending') setNotice('PayPal capture evidence was recorded. The signed webhook will fulfill the purchase when it arrives.');
  }

  // PayPal returns to /billing with a purchase ID. The browser session token is
  // required; the server verifies the order and capture before recording evidence.
  // The signed native webhook remains the fulfillment path for REST purchases.
  useEffect(() => {
    if (!session || returnHandled.current) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('payment') !== 'return') return;
    const purchaseId = params.get('purchaseId');
    if (!purchaseId) return;
    returnHandled.current = true;
    params.delete('payment');
    params.delete('purchaseId');
    const query = params.toString();
    window.history.replaceState({}, '', `${window.location.pathname}${query ? `?${query}` : ''}`);
    void resumePayPalCapture(purchaseId);
  }, [session]);

  async function checkout(product: Product) {
    if (!session || busy) return;
    const pending = purchases.find((purchase) => purchase.sku === product.sku
      && purchase.status === 'pending' && purchase.provider === currentProviderRecord);
    if (pending?.checkout_url) {
      window.location.assign(pending.checkout_url);
      return;
    }
    if (pending && mockSandbox) {
      setNotice('You already have a pending test purchase. Complete or cancel it below.');
      return;
    }
    const key = checkoutKeys.current[product.sku] ?? crypto.randomUUID();
    checkoutKeys.current[product.sku] = key;
    const result = await apiAction(
      '/api/payments/checkout',
      { sku: product.sku, idempotencyKey: key },
      `checkout:${product.sku}`,
      mockSandbox ? 'Test checkout created. Complete it from your pending purchases; no real charge was made.' : 'Checkout created. Opening PayPal…',
    );
    if (result?.checkoutUrl) window.location.assign(result.checkoutUrl);
  }

  function purchaseActions(purchase: Purchase) {
    const ownsCurrentProvider = purchase.provider === currentProviderRecord;
    if (purchase.status === 'pending' && ownsCurrentProvider && mockSandbox) {
      return <div className="inline-actions"><button className="button button-primary button-small" type="button" onClick={() => apiAction('/api/payments/sandbox/complete', { purchaseId: purchase.id }, `complete:${purchase.id}`, 'Test payment completed and fulfillment recorded.')} disabled={Boolean(busy)}>Complete test payment</button><button className="button button-secondary button-small" type="button" onClick={() => apiAction('/api/purchases/cancel', { purchaseId: purchase.id }, `cancel:${purchase.id}`, 'Pending purchase cancelled.')} disabled={Boolean(busy)}>Cancel</button></div>;
    }
    if (purchase.status === 'pending' && ownsCurrentProvider && payPalRest && purchase.provider_capture_id) {
      return <span className="small muted">Capture recorded · waiting for signed webhook</span>;
    }
    if (purchase.status === 'pending' && ownsCurrentProvider && payPalRest) {
      return <div className="inline-actions"><button className="button button-primary button-small" type="button" onClick={() => completePayPalPurchase(purchase)} disabled={Boolean(busy)}>Complete payment</button><button className="button button-secondary button-small" type="button" onClick={() => apiAction('/api/purchases/cancel', { purchaseId: purchase.id }, `cancel:${purchase.id}`, 'Pending purchase cancelled.')} disabled={Boolean(busy)}>Cancel</button></div>;
    }
    if (purchase.status === 'paid') {
      return <div className="inline-actions">{ownsCurrentProvider && (mockSandbox || payPalRest) ? <button className="button button-danger button-small" type="button" onClick={() => apiAction('/api/purchases/refund', { purchaseId: purchase.id }, `refund:${purchase.id}`, mockSandbox ? 'Test refund recorded and compensation applied.' : 'PayPal refund processed.')} disabled={Boolean(busy)}>{mockSandbox ? 'Refund test purchase' : 'Refund via PayPal'}</button> : null}<button className="button button-secondary button-small" type="button" onClick={() => apiAction('/api/purchases/receipt', { purchaseId: purchase.id }, `receipt:${purchase.id}`, mockSandbox ? 'Receipt created in mock mode; no email was sent.' : 'Receipt request processed.')} disabled={Boolean(busy)}>Email receipt</button></div>;
    }
    return <span className="small muted">Provider-managed</span>;
  }

  if (!checked) return <div className="notice">Checking billing access…</div>;
  if (!client) return <div className="notice notice-primary"><strong>Local mode</strong><p className="small">Connect ApplyKit Supabase to load account purchases and payment products.</p></div>;
  if (!session) return <div className="card"><h2>Sign in to manage purchases</h2><p>Your purchase history and checkout are private to your ApplyKit account.</p><SupabaseAuth redirectPath="/billing" /></div>;

  return (
    <div className="billing-panel">
      <div className="notice notice-warning" style={{ marginBottom: 18 }}>
        <strong>{paymentMode === 'live' ? 'Live PayPal checkout' : mockSandbox ? 'Sandbox payments — no real charges' : paymentMode === 'sandbox' ? 'PayPal sandbox checkout' : 'PayPal checkout'}</strong>
        <p className="small">ApplyKit uses server-side prices and never collects card data. Mock checkout makes no network request; PayPal REST checkout uses PayPal’s approval and capture flow. PayPal orders are one-time purchases, and every pass is fixed-term with no auto-renew.</p>
      </div>
      {error ? <div className="notice notice-error" role="alert" style={{ marginBottom: 16 }}>{error}</div> : null}
      {notice ? <div className="notice notice-success" role="status" style={{ marginBottom: 16 }}>{notice}</div> : null}
      {paymentError ? <div className="notice notice-warning" role="alert" style={{ marginBottom: 16 }}>{paymentError}</div> : null}

      <div className="stat-grid">
        <div className="stat"><span>Credit balance</span><strong>{balance ?? '—'}</strong></div>
        <div className="stat"><span>Purchase records</span><strong>{purchases.length}</strong></div>
        <div className="stat"><span>Active subscriptions</span><strong>{subscriptions.filter((item) => item.status === 'active' || item.status === 'trialing').length}</strong></div>
      </div>

      <section className="card">
        <h2>Products</h2>
        <p className="small muted">Products come from ApplyKit’s server-side catalog. CV and cover-letter previews are free; each full download costs a separate 1 credit unless an active in-scope pass covers it. The combined ZIP costs 2 credits total without a Pass and 0 extra with one. There is no first-download or bundle discount. <Link href="/pricing">View the public pricing and scope matrix</Link>.</p>
        {loading ? <p className="small">Loading products…</p> : null}
        {!loading && products.length ? <div className="grid-3">{products.map((product) => <article className="card" key={product.sku} style={{ padding: 16 }}>
          <h3>{productName(product)}</h3>
          <p className="small">{product.product_type === 'entitlement' ? `${product.interval_days ?? '—'}-day pass` : `${product.credit_quantity} credits`} · {productPrice(product)}</p>
          <p className="small muted">{productScope(product)}</p>
          <button className="button button-primary button-small" type="button" onClick={() => checkout(product)} disabled={Boolean(busy)}>{busy === `checkout:${product.sku}` ? 'Creating…' : mockSandbox ? product.product_type === 'entitlement' ? 'Start sandbox pass' : 'Sandbox checkout' : payPalRest && paymentMode === 'sandbox' ? 'PayPal sandbox checkout' : product.product_type === 'entitlement' ? 'Start with PayPal' : 'Buy with PayPal'}</button>
        </article>)}</div> : null}
        {!loading && !products.length && !paymentError ? <p className="small muted">No products are configured for this payment mode and catalog.</p> : null}
      </section>

      <section className="card">
        <h2>Purchase management</h2>
        <p className="small muted">Pending purchases can be completed or cancelled where supported. Paid purchases can be refunded through the current provider or receive an email receipt.</p>
        {purchases.length ? <div className="table-wrap"><table><thead><tr><th>Product</th><th>Amount</th><th>Status</th><th>Date</th><th>Actions</th></tr></thead><tbody>{purchases.map((purchase) => <tr key={purchase.id}><td>{purchase.sku ?? 'ApplyKit purchase'}</td><td>{formatAmount(purchase.amount, purchase.currency)}</td><td>{purchase.status}</td><td>{formatDate(purchase.created_at)}</td><td>{purchaseActions(purchase)}</td></tr>)}</tbody></table></div> : <p className="small muted">No purchases yet.</p>}
      </section>

      <section className="card">
        <h2>Subscriptions</h2>
        <p className="small muted">Mock subscription rows represent fixed-term test access only and do not renew or charge automatically. PayPal Orders API checkouts are one-time purchases; Job, Student, and General passes are fixed-term entitlements with no auto-renew.</p>
        {subscriptions.length ? <div className="table-wrap"><table><thead><tr><th>Pass</th><th>Status</th><th>Current period</th><th>Actions</th></tr></thead><tbody>{subscriptions.map((subscription) => <tr key={subscription.id}><td>{subscription.pass_type ?? 'ApplyKit pass'}<br /><span className="small muted mono">{subscription.provider_subscription_id}</span></td><td>{subscription.status}{subscription.cancel_at_period_end ? ' · cancel at period end' : ''}</td><td>{formatDate(subscription.current_period_start)}<br />to {formatDate(subscription.current_period_end)}</td><td>{mockSandbox && subscription.provider === currentProviderRecord && (subscription.status === 'active' || subscription.status === 'trialing') ? <button className="button button-danger button-small" type="button" onClick={() => apiAction('/api/subscriptions/cancel', { subscriptionId: subscription.id }, `subscription:${subscription.id}`, 'Test subscription cancelled and its entitlement closed.')} disabled={Boolean(busy)}>Cancel test subscription</button> : <span className="small muted">Provider-managed</span>}</td></tr>)}</tbody></table></div> : <p className="small muted">No subscriptions yet.</p>}
      </section>

      <section className="card">
        <h2>Entitlements</h2>
        {entitlements.length ? <ul className="file-list">{entitlements.map((entitlement) => <li key={entitlement.id}><span>{entitlement.product_pass_type}</span><span>{entitlement.status}{entitlement.ends_at ? ` · ends ${formatDate(entitlement.ends_at)}` : ''}</span></li>)}</ul> : <p className="small muted">No passes or entitlements yet.</p>}
        <div className="divider" />
        <p className="small muted">Ordinary credits never expire. Pass expiry is separate from permanent credits.</p>
        <Link className="button button-secondary button-small" href="/account">Account overview</Link>
      </section>
    </div>
  );
}
