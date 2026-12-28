'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useSupabaseSession } from '@/lib/use-supabase-session';

type Purchase = {
  id: string;
  sku: string | null;
  amount: number | string;
  currency: string;
  status: string;
  created_at: string;
};

type Entitlement = {
  id: string;
  product_pass_type: string;
  starts_at: string;
  ends_at: string | null;
  status: string;
};

type OverviewData = {
  displayName: string | null;
  balance: number | null;
  purchases: Purchase[];
  entitlements: Entitlement[];
};

const emptyData: OverviewData = { displayName: null, balance: null, purchases: [], entitlements: [] };

function formatDate(value: string) {
  return new Date(value).toLocaleDateString();
}

export function AccountOverview() {
  const { client, session, checked } = useSupabaseSession();
  const [data, setData] = useState<OverviewData>(emptyData);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!client || !session) {
      setData(emptyData);
      setLoading(false);
      return;
    }

    let active = true;
    setLoading(true);
    setError('');

    async function load() {
      if (!client || !session) return;
      try {
        const [profileResult, purchaseResult, entitlementResult, balanceResult] = await Promise.all([
          client.from('profiles').select('display_name').eq('id', session.user.id).maybeSingle(),
          client.from('purchases').select('id,sku,amount,currency,status,created_at').eq('user_id', session.user.id).order('created_at', { ascending: false }).limit(20),
          client.from('entitlements').select('id,product_pass_type,starts_at,ends_at,status').eq('user_id', session.user.id).order('starts_at', { ascending: false }).limit(20),
          client.from('credit_balances').select('current_balance').eq('user_id', session.user.id).maybeSingle(),
        ]);
        if (profileResult.error) throw profileResult.error;
        if (purchaseResult.error) throw purchaseResult.error;
        if (entitlementResult.error) throw entitlementResult.error;
        if (balanceResult.error) throw balanceResult.error;
        if (!active) return;
        setData({
          displayName: profileResult.data?.display_name ?? null,
          balance: balanceResult.data?.current_balance ?? null,
          purchases: (purchaseResult.data ?? []) as Purchase[],
          entitlements: (entitlementResult.data ?? []) as Entitlement[],
        });
      } catch (caught) {
        if (active) setError(caught instanceof Error ? caught.message : 'Account details could not be loaded.');
      } finally {
        if (active) setLoading(false);
      }
    }

    load();
    return () => { active = false; };
  }, [client, session]);

  if (!checked || !client || !session) return null;

  const activeEntitlements = data.entitlements.filter((entitlement) => entitlement.status === 'active').length;

  return (
    <section className="card account-overview" aria-labelledby="account-overview-title">
      <div className="account-overview-heading">
        <div>
          <span className="eyebrow">YOUR APPLYKIT ACCOUNT</span>
          <h2 id="account-overview-title">Purchases &amp; entitlements</h2>
          <p className="small muted">{data.displayName ? `Profile: ${data.displayName}` : 'Your account is connected to ApplyKit’s private Supabase backend.'}</p>
        </div>
        <Link className="button button-secondary button-small" href="/billing">Billing &amp; credits</Link>
      </div>
      {loading ? <div className="notice">Loading your account details…</div> : null}
      {error ? <div className="notice notice-error" role="alert">{error}</div> : null}
      {!loading && !error ? <>
        <div className="stat-grid">
          <div className="stat"><span>Credit balance</span><strong>{data.balance ?? '—'}</strong></div>
          <div className="stat"><span>Purchase records</span><strong>{data.purchases.length}</strong></div>
          <div className="stat"><span>Active entitlements</span><strong>{activeEntitlements}</strong></div>
        </div>
        <div className="grid-2 account-records">
          <div>
            <h3>Purchase history</h3>
            {data.purchases.length ? <div className="table-wrap"><table><thead><tr><th>Product</th><th>Amount</th><th>Status</th><th>Date</th></tr></thead><tbody>{data.purchases.map((purchase) => <tr key={purchase.id}><td>{purchase.sku ?? 'ApplyKit purchase'}</td><td>{Number(purchase.amount).toFixed(2)} {purchase.currency.toUpperCase()}</td><td>{purchase.status}</td><td>{formatDate(purchase.created_at)}</td></tr>)}</tbody></table></div> : <p className="small muted">No purchases yet. Visit Billing to manage purchases or start sandbox checkout.</p>}
          </div>
          <div>
            <h3>Entitlements</h3>
            {data.entitlements.length ? <ul className="file-list">{data.entitlements.map((entitlement) => <li key={entitlement.id}><span>{entitlement.product_pass_type}</span><span>{entitlement.status}{entitlement.ends_at ? ` · ends ${formatDate(entitlement.ends_at)}` : ''}</span></li>)}</ul> : <p className="small muted">No passes or subscriptions yet.</p>}
          </div>
        </div>
        <p className="small muted">This overview is read-only. Use Billing & credits to manage sandbox purchases, refunds, and subscriptions; live provider actions remain separately gated.</p>
      </> : null}
    </section>
  );
}
