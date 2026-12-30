'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { useSupabaseSession } from '@/lib/use-supabase-session';

type CheckoutResult = {
  error?: string;
  checkoutUrl?: string | null;
  purchaseId?: string;
  transport?: 'mock' | 'rest';
};

export function PricingClient({ sku, enabled, mode, reason }: {
  sku: string;
  enabled: boolean;
  mode: 'sandbox' | 'paypal';
  reason?: string;
}) {
  const router = useRouter();
  const { session, checked } = useSupabaseSession();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [purchaseId, setPurchaseId] = useState('');
  const keys = useRef<Record<string, string>>({});

  async function buy() {
    if (!enabled || busy) return;
    if (!session) {
      router.push(`/account?next=${encodeURIComponent('/pricing')}&product=${encodeURIComponent(sku)}`);
      return;
    }
    setBusy(true); setMessage(''); setPurchaseId('');
    try {
      const key = keys.current[sku] ?? crypto.randomUUID();
      keys.current[sku] = key;
      const response = await fetch('/api/payments/checkout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ sku, idempotencyKey: key }),
      });
      const result = await response.json().catch(() => ({})) as CheckoutResult;
      if (!response.ok) throw new Error(result.error || 'Checkout could not be started.');
      if (result.checkoutUrl) {
        window.location.assign(result.checkoutUrl);
        return;
      }
      if (result.purchaseId && result.transport === 'mock') {
        setPurchaseId(result.purchaseId);
        setMessage('Sandbox checkout created. Complete the test payment from Billing; no real charge was made.');
        return;
      }
      throw new Error('The provider did not return a checkout URL.');
    } catch (caught) {
      setMessage(caught instanceof Error ? caught.message : 'Checkout could not be started.');
    } finally { setBusy(false); }
  }

  if (!checked) return <button className="button button-secondary button-small" type="button" disabled>Checking account…</button>;
  if (!enabled) return <button className="button button-secondary button-small" type="button" disabled title={reason}>{reason || 'Checkout unavailable'}</button>;
  return <>
    <button className="button button-primary button-small" type="button" disabled={busy} onClick={buy}>{busy ? 'Starting checkout…' : !session ? 'Sign in to buy' : mode === 'sandbox' ? 'Start sandbox test' : 'Buy now'}</button>
    {message ? <p className="small form-error" role="alert">{message}</p> : null}
    {purchaseId ? <Link className="button button-secondary button-small" href={`/billing?purchaseId=${encodeURIComponent(purchaseId)}`}>Complete in Billing</Link> : null}
  </>;
}
