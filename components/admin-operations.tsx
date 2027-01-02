'use client';

import { useEffect, useState, type FormEvent } from 'react';
import type { Session, SupabaseClient } from '@supabase/supabase-js';

type Controls = {
  front_end_payments_enabled: boolean;
  credits_enabled: boolean;
  netlify_monitoring_enabled: boolean;
  updated_at: string | null;
  updated_by: string | null;
};

type CatalogProduct = {
  sku: string;
  name: string | null;
  active: boolean;
  is_sandbox: boolean;
  product_type: 'credits' | 'entitlement';
  credit_quantity: number;
  price: number | string;
  pass_type: string | null;
  interval_days: number | null;
  catalog_status: string;
};

type AccessTool = { tool: string; label: string; available: boolean };

type AccessGrant = {
  id: string;
  email: string;
  unlimited_access: boolean;
  credit_amount: number;
  tool_slugs: string[];
  free_lifetime: boolean;
  expires_at: string | null;
  status: 'active' | 'revoked';
  created_at: string;
};

const liveSkus = ['credits_single', 'credits_starter', 'credits_creator', 'job_search_pass_30d', 'student_pass_90d', 'all_access_pass_90d'] as const;

const emptyGrantForm = {
  email: '',
  creditAmount: '0',
  unlimited: false,
  toolSlugs: [] as string[],
  lifetime: true,
  expiresAt: '',
};

function formatDate(value: string | null) {
  return value ? new Date(value).toLocaleString() : '—';
}

function grantDescription(grant: AccessGrant) {
  const access = grant.unlimited_access
    ? 'Unlimited tool access'
    : grant.tool_slugs.length
      ? `Tools: ${grant.tool_slugs.join(', ')}`
      : 'No tool access';
  return `${access}${grant.credit_amount ? ` · ${grant.credit_amount} credits` : ''}`;
}

export function AdminOperations({
  client,
  session,
  isOwner,
  onChanged,
}: {
  client: SupabaseClient;
  session: Session;
  isOwner: boolean;
  onChanged?: () => void;
}) {
  const [controls, setControls] = useState<Controls | null>(null);
  const [products, setProducts] = useState<CatalogProduct[]>([]);
  const [tools, setTools] = useState<AccessTool[]>([]);
  const [grants, setGrants] = useState<AccessGrant[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadVersion, setLoadVersion] = useState(0);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [savingControls, setSavingControls] = useState(false);
  const [productBusy, setProductBusy] = useState('');
  const [grantBusy, setGrantBusy] = useState(false);
  const [grantBusyId, setGrantBusyId] = useState('');
  const [grantForm, setGrantForm] = useState(emptyGrantForm);

  useEffect(() => {
    let active = true;
    if (!isOwner) {
      setLoaded(true);
      return () => { active = false; };
    }
    setLoaded(false);
    setError('');
    async function load() {
      if (!client || !session) return;
      const [controlResult, productResult, toolResult, grantResult] = await Promise.all([
        client.from('admin_platform_controls').select('front_end_payments_enabled,credits_enabled,netlify_monitoring_enabled,updated_at,updated_by').eq('id', true).maybeSingle(),
        client.from('credit_products').select('sku,name,active,is_sandbox,product_type,credit_quantity,price,pass_type,interval_days,catalog_status').order('sort_order'),
        client.from('access_tool_catalog').select('tool,label,available').order('label'),
        client.from('admin_access_grants').select('id,email,unlimited_access,credit_amount,tool_slugs,free_lifetime,expires_at,status,created_at').order('created_at', { ascending: false }).limit(100),
      ]);
      if (!active) return;
      const firstError = controlResult.error ?? productResult.error ?? toolResult.error ?? grantResult.error;
      if (firstError) {
        setError('Owner operations require migration 20261228000012_admin_operations_and_v2.sql. Existing admin data is unchanged; apply that migration before using these controls.');
      } else {
        setControls(controlResult.data as Controls | null);
        setProducts((productResult.data ?? []) as CatalogProduct[]);
        setTools((toolResult.data ?? []) as AccessTool[]);
        setGrants((grantResult.data ?? []) as AccessGrant[]);
      }
      setLoaded(true);
    }
    void load().catch((caught) => {
      if (active) {
        setError(caught instanceof Error ? caught.message : 'Owner operations could not be loaded.');
        setLoaded(true);
      }
    });
    return () => { active = false; };
  }, [client, session, isOwner, loadVersion]);

  function refresh() {
    setLoadVersion((version) => version + 1);
    onChanged?.();
  }

  async function saveControls() {
    if (!controls || !isOwner) return;
    setSavingControls(true); setError(''); setNotice('');
    const { error: saveError } = await client.rpc('set_platform_controls', {
      p_front_end_payments_enabled: controls.front_end_payments_enabled,
      p_credits_enabled: controls.credits_enabled,
      p_netlify_monitoring_enabled: controls.netlify_monitoring_enabled,
    });
    setSavingControls(false);
    if (saveError) setError(saveError.message);
    else {
      setNotice('Owner platform controls saved. They apply to new front-end checkout creation; verified capture, webhooks, refunds, and existing purchase reconciliation remain available.');
      refresh();
    }
  }

  async function toggleProduct(product: CatalogProduct) {
    if (!isOwner || !liveSkus.includes(product.sku as typeof liveSkus[number])) return;
    setProductBusy(product.sku); setError(''); setNotice('');
    const { error: productError } = await client.rpc('set_live_product_enabled', {
      p_sku: product.sku,
      p_enabled: !product.active,
    });
    setProductBusy('');
    if (productError) setError(productError.message);
    else {
      setNotice(`${product.sku} ${product.active ? 'disabled' : 'enabled'} by the signed-in owner. No inactive anchor was changed.`);
      refresh();
    }
  }

  async function approveAllProducts() {
    if (!isOwner) return;
    setProductBusy('approve-all'); setError(''); setNotice('');
    const { data, error: approvalError } = await client.rpc('approve_live_paypal_catalog', {});
    setProductBusy('');
    if (approvalError) setError(approvalError.message);
    else {
      setNotice(`Approved ${data ?? 6} one-time SKUs for the confirmed owner. PDF/Image Plus and Seller Pro anchors remain inactive.`);
      refresh();
    }
  }

  async function setCreditCatalogEnabled(enabled: boolean) {
    if (!isOwner) return;
    setProductBusy('credit-catalog'); setError(''); setNotice('');
    const { error: catalogError } = await client.rpc('set_credit_catalog_enabled', {
      p_enabled: enabled,
    });
    setProductBusy('');
    if (catalogError) setError(catalogError.message);
    else {
      setNotice(`All three credit products ${enabled ? 'enabled' : 'disabled'} for new checkout. Existing purchases and verified fulfillment are unchanged.`);
      refresh();
    }
  }

  async function createGrant(event: FormEvent) {
    event.preventDefault();
    if (!isOwner) return;
    const email = grantForm.email.trim();
    const creditAmount = Number(grantForm.creditAmount || '0');
    if (!email) { setError('Enter the registered email address.'); return; }
    if (!Number.isSafeInteger(creditAmount) || creditAmount < 0 || creditAmount > 1000000) {
      setError('Credit amount must be a whole number between 0 and 1000000.'); return;
    }
    if (!grantForm.unlimited && creditAmount === 0 && grantForm.toolSlugs.length === 0) {
      setError('Choose unlimited access, a credit amount, or at least one tool.'); return;
    }
    let expiresAt: Date | null = null;
    if (!grantForm.lifetime) {
      expiresAt = new Date(grantForm.expiresAt);
      if (!grantForm.expiresAt || Number.isNaN(expiresAt.getTime()) || expiresAt.getTime() <= Date.now()) {
        setError('Choose a future expiry date, or select lifetime access.'); return;
      }
    }
    setGrantBusy(true); setError(''); setNotice('');
    try {
      const { error: grantError } = await client.rpc('grant_user_access', {
        p_email: email,
        p_idempotency_key: crypto.randomUUID(),
        p_unlimited_access: grantForm.unlimited,
        p_credit_amount: creditAmount,
        p_tool_slugs: grantForm.toolSlugs,
        p_free_lifetime: grantForm.lifetime,
        p_expires_at: expiresAt?.toISOString() ?? null,
      });
      if (grantError) throw grantError;
      setNotice(`Access grant created for ${email}. Credits, when requested, are exactly the entered amount and never expire.`);
      setGrantForm(emptyGrantForm);
      refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The access grant could not be created.');
    } finally {
      setGrantBusy(false);
    }
  }

  async function setGrantActive(grant: AccessGrant, active: boolean) {
    if (!isOwner) return;
    setGrantBusyId(grant.id); setError(''); setNotice('');
    const { error: grantError } = await client.rpc('set_user_access_grant_active', {
      p_grant_id: grant.id,
      p_active: active,
    });
    setGrantBusyId('');
    if (grantError) setError(grantError.message);
    else {
      setNotice(`Access grant ${active ? 'reactivated' : 'revoked'} for ${grant.email}. Previously issued credits were not reversed.`);
      refresh();
    }
  }

  if (!isOwner) {
    return <section className="card"><h2>Owner operations</h2><div className="notice">Owner role required for payment controls and email access grants.</div></section>;
  }
  if (!loaded) return <div className="notice">Loading owner operations…</div>;

  return <div className="admin-operations">
    {error ? <div className="notice notice-error" role="alert" style={{ marginBottom: 16 }}>{error}</div> : null}
    {notice ? <div className="notice notice-success" role="status" style={{ marginBottom: 16 }}>{notice}</div> : null}

    <section className="card" id="owner-platform-controls">
      <h2>Front-end payments, credits &amp; monitoring</h2>
      <p className="small">Owner-only switches for new front-end checkout creation. Disabling payments does not cancel orders or block verified webhooks, capture reconciliation, refunds, or reservation reversal.</p>
      <div className="form-actions">
        <label className="checkbox-row"><input type="checkbox" checked={controls?.front_end_payments_enabled ?? false} disabled={!controls || savingControls} onChange={(event) => setControls((current) => current ? { ...current, front_end_payments_enabled: event.target.checked } : current)} /> Front-end payments</label>
        <label className="checkbox-row"><input type="checkbox" checked={controls?.credits_enabled ?? false} disabled={!controls || savingControls} onChange={(event) => setControls((current) => current ? { ...current, credits_enabled: event.target.checked } : current)} /> Credit purchases</label>
        <label className="checkbox-row"><input type="checkbox" checked={controls?.netlify_monitoring_enabled ?? false} disabled={!controls || savingControls} onChange={(event) => setControls((current) => current ? { ...current, netlify_monitoring_enabled: event.target.checked } : current)} /> Netlify credit &amp; user monitoring</label>
      </div>
      <button className="button button-primary" type="button" onClick={() => { void saveControls(); }} disabled={!controls || savingControls}>{savingControls ? 'Saving…' : 'Save owner controls'}</button>
      <p className="small muted">Netlify monitoring is a stored preference, not a claim of a live Netlify API connection. Use the manual Netlify snapshots and ApplyKit user/credit counts above; configure any Netlify credentials separately.</p>
      {controls?.updated_at ? <p className="small muted">Last changed {formatDate(controls.updated_at)} by {controls.updated_by ?? 'owner'}.</p> : null}
    </section>

    <section className="card" id="owner-catalog-controls">
      <h2>Live catalog toggles</h2>
      <p className="small">Exactly six one-time products share the owner-approval pipeline. Approve all six only after sandbox verification; enabling a product records the confirmed signed-in owner and does not change provider credentials or activate an inactive anchor.</p>
      <div className="table-wrap"><table><thead><tr><th>Product</th><th>Terms</th><th>State</th><th>Owner action</th></tr></thead><tbody>
        {products.filter((product) => liveSkus.includes(product.sku as typeof liveSkus[number])).map((product) => <tr key={product.sku}>
          <td><strong>{product.name ?? product.sku}</strong><br /><span className="mono small">{product.sku}</span></td>
          <td>${Number(product.price).toFixed(2)} · {product.product_type === 'credits' ? `${product.credit_quantity} credit${product.credit_quantity === 1 ? '' : 's'}` : `${product.interval_days}-day pass`}</td>
          <td>{product.active ? 'Enabled' : 'Disabled / pending approval'}</td>
          <td><button className="button button-secondary button-small" type="button" onClick={() => { void toggleProduct(product); }} disabled={productBusy === product.sku}>{productBusy === product.sku ? 'Saving…' : product.active ? 'Disable' : 'Enable'}</button></td>
        </tr>)}
      </tbody></table></div>
      <div className="form-actions">
        <button className="button button-primary button-small" type="button" onClick={() => { void approveAllProducts(); }} disabled={productBusy === 'approve-all'}>{productBusy === 'approve-all' ? 'Approving…' : 'Approve all 6 SKUs'}</button>
        <button className="button button-secondary button-small" type="button" onClick={() => { void setCreditCatalogEnabled(true); }} disabled={productBusy === 'credit-catalog' || !products.some((product) => liveSkus.includes(product.sku as typeof liveSkus[number]) && product.product_type === 'credits' && !product.active)}>{productBusy === 'credit-catalog' ? 'Saving…' : 'Enable all credit products'}</button>
        <button className="button button-danger button-small" type="button" onClick={() => { void setCreditCatalogEnabled(false); }} disabled={productBusy === 'credit-catalog' || !products.some((product) => liveSkus.includes(product.sku as typeof liveSkus[number]) && product.product_type === 'credits' && product.active)}>{productBusy === 'credit-catalog' ? 'Saving…' : 'Disable all credit products'}</button>
      </div>
      <p className="small muted">These buttons change only the three credit products’ availability for new checkout. They do not erase balances, cancel purchases, or grant access to inactive anchors.</p>
      <p className="small muted">Inactive anchors — no Buy button, checkout RPC, or product-pass grant (owner-selected tool access is separate): {products.filter((product) => !liveSkus.includes(product.sku as typeof liveSkus[number]) && !product.is_sandbox).map((product) => product.sku).join(', ') || 'PDF/Image Plus, Seller Pro'}.</p>
    </section>

    <section className="card" id="owner-email-access">
      <h2>Email-based access manager</h2>
      <p className="small">Grant access only to an existing registered ApplyKit email. Choose credits, unlimited tool access, or selected tools. Selected tools use checkboxes; unlimited access covers every tool when it becomes available. Lifetime access has no expiry; dated access requires a future expiry. Ordinary credits never expire.</p>
      <form onSubmit={createGrant}>
        <div className="field"><label htmlFor="grant-email">Registered email</label><input id="grant-email" type="email" value={grantForm.email} onChange={(event) => setGrantForm({ ...grantForm, email: event.target.value })} placeholder="user@example.com" required /></div>
        <div className="field"><label htmlFor="grant-credits">Credit amount (optional)</label><input id="grant-credits" type="number" min="0" max="1000000" step="1" value={grantForm.creditAmount} onChange={(event) => setGrantForm({ ...grantForm, creditAmount: event.target.value })} /></div>
        <label className="checkbox-row"><input type="checkbox" checked={grantForm.unlimited} onChange={(event) => setGrantForm({ ...grantForm, unlimited: event.target.checked, toolSlugs: event.target.checked ? [] : grantForm.toolSlugs })} /> Unlimited access to all tools</label>
        <fieldset disabled={grantForm.unlimited}>
          <legend>Specific tool access (optional with unlimited access)</legend>
          <details className="admin-tool-picker">
            <summary>Choose tools from the dropdown ({grantForm.toolSlugs.length} selected)</summary>
            <div className="admin-tool-picker-menu">
              {tools.map((tool) => <label className="checkbox-row" key={tool.tool}><input type="checkbox" disabled={!tool.available} checked={grantForm.toolSlugs.includes(tool.tool)} onChange={(event) => setGrantForm({ ...grantForm, toolSlugs: event.target.checked ? [...grantForm.toolSlugs, tool.tool] : grantForm.toolSlugs.filter((slug) => slug !== tool.tool) })} /> {tool.label} <span className="mono small">{tool.tool}{tool.available ? '' : ' — not implemented'}</span></label>)}
            </div>
          </details>
          <p className="small muted">Tick only the functions this account should receive. A selected tool grant is owner-created access; it does not make that tool free for other users.</p>
        </fieldset>
        <label className="checkbox-row"><input type="checkbox" checked={grantForm.lifetime} onChange={(event) => setGrantForm({ ...grantForm, lifetime: event.target.checked })} /> Lifetime access (no expiry)</label>
        {!grantForm.lifetime ? <div className="field"><label htmlFor="grant-expiry">Access expiry</label><input id="grant-expiry" type="datetime-local" value={grantForm.expiresAt} onChange={(event) => setGrantForm({ ...grantForm, expiresAt: event.target.value })} required /></div> : null}
        <button className="button button-primary" type="submit" disabled={grantBusy || (!grantForm.unlimited && !tools.some((tool) => tool.available))}>{grantBusy ? 'Creating grant…' : 'Create access grant'}</button>
      </form>
      <p className="small muted">Review the email and options before submitting. This form never assigns an admin/owner role and does not bypass payment confirmation.</p>

      <h3>Access grants</h3>
      {grants.length ? <div className="table-wrap"><table><thead><tr><th>Email</th><th>Access / credits</th><th>Expiry</th><th>Status</th><th>Action</th></tr></thead><tbody>{grants.map((grant) => <tr key={grant.id}>
        <td>{grant.email}</td><td>{grantDescription(grant)}</td><td>{grant.free_lifetime ? 'Lifetime' : formatDate(grant.expires_at)}</td><td>{grant.status}</td>
        <td><button className="button button-secondary button-small" type="button" onClick={() => { void setGrantActive(grant, grant.status !== 'active'); }} disabled={grantBusyId === grant.id}>{grantBusyId === grant.id ? 'Saving…' : grant.status === 'active' ? 'Revoke' : 'Reactivate'}</button></td>
      </tr>)}</tbody></table></div> : <p className="small muted">No email access grants have been created.</p>}
    </section>
  </div>;
}
