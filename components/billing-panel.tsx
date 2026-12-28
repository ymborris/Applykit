'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { SupabaseAuth } from '@/components/supabase-auth';
import { useSupabaseSession } from '@/lib/use-supabase-session';

type Product = {
  sku: string;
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

function formatDate(value: string | null) {
  return value ? new Date(value).toLocaleString() : '—';
}

function formatAmount(value: number | string, currency: string) {
  return `${Number(value).toFixed(2)} ${currency.toUpperCase()}`;
}

function productName(product: Product) {
  if (product.product_type === 'entitlement') return 'Job-Search Pass';
  if (product.sku === 'sandbox_photo_credit') return 'Single photo credit';
  if (product.sku === 'sandbox_credits_4') return 'Four-credit pack';
  return product.sku;
}

export function BillingPanel() {
  const { client, session, checked } = useSupabaseSession();
  const [products, setProducts] = useState<Product[]>([]);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [entitlements, setEntitlements] = useState<Entitlement[]>([]);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [balance, setBalance] = useState<number | null>(null);
  const [paymentMode, setPaymentMode] = useState<'sandbox' | 'live' | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [paymentError, setPaymentError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const checkoutKeys = useRef<Record<string, string>>({});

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
          client.from('purchases').select('id,sku,amount,currency,status,provider,created_at').eq('user_id', session.user.id).order('created_at', { ascending: false }).limit(50),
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
        let nextMode: 'sandbox' | 'live' | null = null;
        try {
          const response = await fetch('/api/payments/products', {
            headers: { Authorization: `Bearer ${session.access_token}` },
          });
          const body = await response.json() as { products?: Product[]; mode?: 'sandbox' | 'live'; error?: string };
          if (!response.ok) throw new Error(body.error ?? 'Products could not be loaded.');
          nextProducts = body.products ?? [];
          nextMode = body.mode ?? null;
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

  // A key belongs to one checkout attempt. Once that attempt reaches a final
  // state, the next click can start a new purchase instead of reusing its key.
  useEffect(() => {
    for (const sku of Object.keys(checkoutKeys.current)) {
      const pending = purchases.some((purchase) => purchase.sku === sku && purchase.status === 'pending' && purchase.provider === 'sandbox');
      const known = purchases.some((purchase) => purchase.sku === sku);
      if (known && !pending) delete checkoutKeys.current[sku];
    }
  }, [purchases]);

  async function apiAction(path: string, body: Record<string, string>, busyKey: string, success: string): Promise<boolean> {
    if (!session) return false;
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
      const result = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(result.error ?? 'The payment request failed.');
      setNotice(success);
      setRefreshKey((key) => key + 1);
      return true;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The payment request failed.');
      return false;
    } finally {
      setBusy('');
    }
  }

  async function checkout(product: Product) {
    if (!session || busy) return;
    const pending = purchases.find((purchase) => purchase.sku === product.sku && purchase.status === 'pending' && purchase.provider === 'sandbox');
    if (pending) {
      setNotice('You already have a pending sandbox purchase. Complete or cancel it below.');
      return;
    }
    const key = checkoutKeys.current[product.sku] ?? crypto.randomUUID();
    checkoutKeys.current[product.sku] = key;
    await apiAction(
      '/api/payments/checkout',
      { sku: product.sku, idempotencyKey: key },
      `checkout:${product.sku}`,
      'Sandbox checkout created. Complete it from your pending purchases; no real charge was made.',
    );
  }

  if (!checked) return <div className="notice">Checking billing access…</div>;
  if (!client) return <div className="notice notice-primary"><strong>Local mode</strong><p className="small">Connect ApplyKit Supabase to load account purchases and payment products.</p></div>;
  if (!session) return <div className="card"><h2>Sign in to manage purchases</h2><p>Your purchase history and sandbox checkout are private to your ApplyKit account.</p><SupabaseAuth redirectPath="/billing" /></div>;

  const sandboxActions = paymentMode === 'sandbox';

  return (
    <div className="billing-panel">
      <div className="notice notice-warning" style={{ marginBottom: 18 }}>
        <strong>{sandboxActions ? 'Sandbox payments — no real charges' : 'Live provider configuration required'}</strong>
        <p className="small">This build does not collect card data or submit KYC. Sandbox checkout uses zero-price test products and is disabled in production. Live provider integration remains a separate approval gate.</p>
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
        <p className="small muted">Products are loaded from ApplyKit’s server-side catalog. Sandbox products are test data only.</p>
        {loading ? <p className="small">Loading products…</p> : null}
        {!loading && products.length ? <div className="grid-3">{products.map((product) => <article className="card" key={product.sku} style={{ padding: 16 }}><h3>{productName(product)}</h3><p className="small">{product.product_type === 'entitlement' ? `${product.interval_days ?? '—'}-day sandbox subscription` : `${product.credit_quantity} credits`} · {formatAmount(product.price, product.currency)}</p>{sandboxActions ? <button className="button button-primary button-small" type="button" onClick={() => checkout(product)} disabled={Boolean(busy)}>{busy === `checkout:${product.sku}` ? 'Creating…' : product.product_type === 'entitlement' ? 'Start sandbox subscription' : 'Sandbox checkout'}</button> : <span className="small muted">Checkout requires the approved live provider.</span>}</article>)}</div> : null}
        {!loading && !products.length && !paymentError ? <p className="small muted">No products are configured for this payment mode.</p> : null}
      </section>

      <section className="card">
        <h2>Purchase management</h2>
        <p className="small muted">Pending sandbox purchases can be completed or cancelled. Paid sandbox purchases can be refunded; refunds create compensating ledger entries.</p>
        {purchases.length ? <div className="table-wrap"><table><thead><tr><th>Product</th><th>Amount</th><th>Status</th><th>Date</th><th>Actions</th></tr></thead><tbody>{purchases.map((purchase) => {
          const canManage = sandboxActions && purchase.provider === 'sandbox';
          return <tr key={purchase.id}><td>{purchase.sku ?? 'ApplyKit purchase'}</td><td>{formatAmount(purchase.amount, purchase.currency)}</td><td>{purchase.status}</td><td>{formatDate(purchase.created_at)}</td><td>{canManage && purchase.status === 'pending' ? <div className="inline-actions"><button className="button button-primary button-small" type="button" onClick={() => apiAction('/api/payments/sandbox/complete', { purchaseId: purchase.id }, `complete:${purchase.id}`, 'Sandbox payment completed and fulfillment recorded.')} disabled={Boolean(busy)}>Complete test payment</button><button className="button button-secondary button-small" type="button" onClick={() => apiAction('/api/purchases/cancel', { purchaseId: purchase.id }, `cancel:${purchase.id}`, 'Pending purchase cancelled.')} disabled={Boolean(busy)}>Cancel</button></div> : canManage && purchase.status === 'paid' ? <button className="button button-danger button-small" type="button" onClick={() => apiAction('/api/purchases/refund', { purchaseId: purchase.id }, `refund:${purchase.id}`, 'Sandbox refund recorded and compensation applied.')} disabled={Boolean(busy)}>Refund test purchase</button> : <span className="small muted">No self-service action</span>}</td></tr>;
        })}</tbody></table></div> : <p className="small muted">No purchases yet.</p>}
      </section>

      <section className="card">
        <h2>Subscriptions</h2>
        <p className="small muted">Sandbox subscriptions represent test access only and do not renew or charge automatically.</p>
        {subscriptions.length ? <div className="table-wrap"><table><thead><tr><th>Pass</th><th>Status</th><th>Current period</th><th>Actions</th></tr></thead><tbody>{subscriptions.map((subscription) => <tr key={subscription.id}><td>{subscription.pass_type ?? 'ApplyKit pass'}<br /><span className="small muted mono">{subscription.provider_subscription_id}</span></td><td>{subscription.status}{subscription.cancel_at_period_end ? ' · cancel at period end' : ''}</td><td>{formatDate(subscription.current_period_start)}<br />to {formatDate(subscription.current_period_end)}</td><td>{sandboxActions && subscription.provider === 'sandbox' && (subscription.status === 'active' || subscription.status === 'trialing') ? <button className="button button-danger button-small" type="button" onClick={() => apiAction('/api/subscriptions/cancel', { subscriptionId: subscription.id }, `subscription:${subscription.id}`, 'Sandbox subscription cancelled and its test entitlement closed.')} disabled={Boolean(busy)}>Cancel test subscription</button> : <span className="small muted">Provider-managed</span>}</td></tr>)}</tbody></table></div> : <p className="small muted">No subscriptions yet.</p>}
      </section>

      <section className="card">
        <h2>Entitlements</h2>
        {entitlements.length ? <ul className="file-list">{entitlements.map((entitlement) => <li key={entitlement.id}><span>{entitlement.product_pass_type}</span><span>{entitlement.status}{entitlement.ends_at ? ` · ends ${formatDate(entitlement.ends_at)}` : ''}</span></li>)}</ul> : <p className="small muted">No passes or entitlements yet.</p>}
        <div className="divider" />
        <p className="small muted">Ordinary credits never expire. Pass expiry is separate. Live provider renewal, cancellation, and refund actions remain gated.</p>
        <Link className="button button-secondary button-small" href="/account">Account overview</Link>
      </section>
    </div>
  );
}
