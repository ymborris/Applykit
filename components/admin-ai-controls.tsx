'use client';

import { useEffect, useState } from 'react';
import { Icon } from '@/components/icons';
import { useSupabaseSession } from '@/lib/use-supabase-session';
import { paidOutputForTool } from '@/src/lib/monetization';

type ProviderKeyStatus = { name: string; configured: boolean };

type ProviderKeyReport = {
  text: ProviderKeyStatus[];
  translate: ProviderKeyStatus[];
  search: ProviderKeyStatus[];
};

type ProviderControl = {
  unit: string;
  status: 'locked' | 'active' | 'inactive';
  free_status: 'locked' | 'active' | 'inactive';
  spike_status: 'pending' | 'passed' | 'failed';
  measured_cost_usd: number | string | null;
  credit_cost: number | null;
  monthly_budget_usd: number | string | null;
  evidence: Record<string, unknown> | null;
};

const AI_UNIT_LABELS: Record<string, string> = {
  'plagiarism-report': 'Full web-similarity report',
  'ai-essay': 'AI Essay Writer',
  'advanced-grammar': 'Advanced Grammar rewrite',
  'ai-summary': 'AI Summary',
  'ai-flashcards': 'AI Flashcards',
  'ai-practice-test': 'AI Practice Test',
  paraphraser: 'Paraphraser',
  'seller-keyword-ai': 'Keyword research assistant',
  'listing-improver': 'Listing improver',
  'review-insights-ai': 'Review insights AI summary',
  translate_block: 'Translate & Text block',
};

const UNITS = Object.keys(AI_UNIT_LABELS);

/**
 * Owner/admin AI controls, two tiers (invisible to visitors):
 *  1. Free AI quota — the founder's own free-tier provider keys. A global
 *     switch plus per-unit toggles; no spikes and no budget accounting.
 *  2. Reserve — the measured-cost monthly budget system, with a master
 *     switch. Used automatically when the free tier is off for a unit or the
 *     provider call fails there (quota exhausted). Visitors never see which
 *     tier served them; pricing and credit checks are identical in both.
 */
export function AdminAiControls() {
  const { client, session, checked } = useSupabaseSession();
  const [loaded, setLoaded] = useState(false);
  const [available, setAvailable] = useState(true);
  const [controls, setControls] = useState<ProviderControl[]>([]);
  const [budget, setBudget] = useState<string>('');
  const [budgetDefault, setBudgetDefault] = useState('');
  const [freeEnabled, setFreeEnabled] = useState(true);
  const [reserveEnabled, setReserveEnabled] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [forms, setForms] = useState<Record<string, { measuredCost: string; unitBudget: string; layoutReviewed?: boolean }>>({});
  const [keyStatus, setKeyStatus] = useState<ProviderKeyReport | null>(null);

  useEffect(() => {
    if (!client || !session) { setLoaded(true); return; }
    let active = true;
    setError(''); setNotice('');
    async function load() {
      if (!client || !session) return;
      try {
        const controlsResult = await client.from('provider_unit_controls').select('unit,status,free_status,spike_status,measured_cost_usd,credit_cost,monthly_budget_usd,evidence');
        const budgetResult = await client.rpc('get_ai_budget_settings');
        const settingsResult = await client.from('site_settings').select('key,value').in('key', ['ai_free_enabled', 'ai_reserve_enabled']);
        if (!active) return;
        if (controlsResult.error) {
          setAvailable(false);
          setLoaded(true);
          return;
        }
        setControls((controlsResult.data ?? []) as ProviderControl[]);
        if (!budgetResult.error) {
          const settings = budgetResult.data as { monthlyBudgetUsd?: number | string } | null;
          const value = settings?.monthlyBudgetUsd;
          setBudget(value !== undefined && value !== null ? String(value) : '25');
          setBudgetDefault(value !== undefined && value !== null ? String(value) : '25');
        }
        if (!settingsResult.error) {
          for (const row of (settingsResult.data ?? []) as Array<{ key: string; value: string }>) {
            if (row.key === 'ai_free_enabled') setFreeEnabled(row.value === 'true');
            if (row.key === 'ai_reserve_enabled') setReserveEnabled(row.value === 'true');
          }
        }
        setAvailable(true);
        setLoaded(true);
      } catch (caught) {
        if (active) { setError(caught instanceof Error ? caught.message : 'AI controls could not be loaded.'); setLoaded(true); }
      }
    }
    void load();
    return () => { active = false; };
  }, [client, session, notice]);

  useEffect(() => {
    if (!client || !session) return;
    let active = true;
    fetch('/api/ai/provider-status')
      .then((response) => response.ok ? response.json() : null)
      .then((data: ProviderKeyReport | null) => { if (active && data) setKeyStatus(data); })
      .catch(() => undefined);
    return () => { active = false; };
  }, [client, session]);

  async function saveToggle(key: 'ai_free_enabled' | 'ai_reserve_enabled', value: boolean) {
    setError(''); setNotice('');
    setBusy(true);
    try {
      const { error: rpcError } = await client!.rpc('update_site_setting', { p_key: key, p_value: value ? 'true' : 'false' });
      if (rpcError) setError(rpcError.message);
      else {
        if (key === 'ai_free_enabled') setFreeEnabled(value);
        else setReserveEnabled(value);
        setNotice(key === 'ai_free_enabled'
          ? `Free AI quota tier ${value ? 'ENABLED' : 'DISABLED'} — applied site-wide within a minute.`
          : `Reserve tier ${value ? 'ENABLED' : 'DISABLED'} — applied site-wide within a minute.`);
      }
    } finally { setBusy(false); }
  }

  async function setFreeUnit(unit: string, status: 'active' | 'inactive' | 'locked') {
    setError(''); setNotice('');
    setBusy(true);
    try {
      const { error: rpcError } = await client!.rpc('set_ai_free_unit_control', { p_unit: unit, p_status: status });
      if (rpcError) setError(rpcError.message);
      else setNotice(`${AI_UNIT_LABELS[unit] ?? unit}: free-tier ${status}.`);
    } finally { setBusy(false); }
  }

  async function saveBudget() {
    setError(''); setNotice('');
    const value = Number(budget);
    if (!Number.isFinite(value) || value < 0) { setError('Enter a non-negative monthly AI budget.'); return; }
    setBusy(true);
    try {
      const { error: rpcError } = await client!.rpc('set_ai_budget_settings', { p_monthly_budget_usd: value });
      if (rpcError) setError(rpcError.message);
      else setNotice(`Monthly AI reserve budget saved: $${value}. A spent budget switches paid AI tools to their free deterministic versions instead of blocking users.`);
    } finally { setBusy(false); }
  }

  async function setUnit(unit: string, status: 'locked' | 'active' | 'inactive') {
    setError(''); setNotice('');
    const form = forms[unit] ?? { measuredCost: '', unitBudget: '' };
    const measured = form.measuredCost.trim() === '' ? null : Number(form.measuredCost);
    const unitBudget = form.unitBudget.trim() === '' ? null : Number(form.unitBudget);
    if (measured !== null && (!Number.isFinite(measured) || measured < 0 || measured > 0.75)) {
      setError('Measured cost must be between 0 and 0.75 USD.'); return;
    }
    if (unitBudget !== null && (!Number.isFinite(unitBudget) || unitBudget < 0)) {
      setError('The per-unit budget must be a non-negative number.'); return;
    }
    setBusy(true);
    try {
      const current = controls.find((row) => row.unit === unit);
      const measuredValue = measured ?? (current?.measured_cost_usd !== null && current?.measured_cost_usd !== undefined ? Number(current.measured_cost_usd) : null);
      const evidence: Record<string, unknown> = { ...(current?.evidence ?? {}) };
      if (status === 'active') evidence.cost_spike_passed = 'true';
      // Translate also requires the reviewed layout sample before activation.
      if (unit === 'translate_block' && (forms[unit]?.layoutReviewed || evidence.layout_sample_reviewed === 'true')) {
        evidence.layout_sample_reviewed = 'true';
      }
      const { data, error: rpcError } = await client!.rpc('set_ai_unit_control', {
        p_unit: unit, p_status: status, p_spike_status: status === 'active' ? 'passed' : current?.spike_status ?? 'pending',
        p_measured_cost_usd: measuredValue, p_evidence: evidence,
        p_monthly_budget_usd: unitBudget ?? (current?.monthly_budget_usd !== null && current?.monthly_budget_usd !== undefined ? Number(current.monthly_budget_usd) : 0),
      });
      if (rpcError) setError(rpcError.message);
      else {
        const result = data as { creditCost?: number | null } | null;
        setNotice(status === 'active'
          ? `${AI_UNIT_LABELS[unit] ?? unit} activated at ${result?.creditCost ?? '?'} credit(s) per unit (reserve tier).`
          : `${AI_UNIT_LABELS[unit] ?? unit} set to ${status}.`);
        const refresh = await client!.from('provider_unit_controls').select('unit,status,free_status,spike_status,measured_cost_usd,credit_cost,monthly_budget_usd,evidence');
        if (!refresh.error) setControls((refresh.data ?? []) as ProviderControl[]);
      }
    } finally { setBusy(false); }
  }

  if (!loaded) return <div className="card"><p className="small muted">Loading AI controls…</p></div>;
  if (!available) {
    return <div className="card"><h2>AI tier controls</h2><div className="notice notice-warning">AI controls are unavailable because the provider control tables could not be read. Apply the AI migrations, then reload.</div></div>;
  }

  const freeOn = (unit: string) => controls.find((row) => row.unit === unit)?.free_status === 'active';
  const reserveOn = (unit: string) => controls.find((row) => row.unit === unit)?.status === 'active';

  return <>
    <section className="card" id="ai-free-tier">
      <div className="card-heading-row"><div><span className="eyebrow">TIER 1 · FOUNDER KEYS · NO BUDGET SPEND</span><h2>Free AI quota</h2></div><Icon name="sparkles" className="card-heading-icon" /></div>
      <div className="notice notice-secondary"><strong>Visitors never see this.</strong><p className="small">AI features run on your own free-tier provider keys first. No budget accounting happens in this tier. When a key's quota runs out (or you disable a unit here), the reserve tier below takes over automatically — the visitor experience and pricing stay identical.</p></div>
      <div className="form-row">
        <div className="field">
          <label htmlFor="ai-free-enabled">Free AI quota tier</label>
          <div className="form-actions">
            <span className={`pill ${freeEnabled ? 'pill-success' : 'pill-pending'}`}>{freeEnabled ? 'ENABLED' : 'DISABLED'}</span>
            <button className={`button ${freeEnabled ? 'button-secondary' : 'button-primary'}`} type="button" disabled={busy} onClick={() => saveToggle('ai_free_enabled', !freeEnabled)}>{freeEnabled ? 'Turn free tier off' : 'Turn free tier on'}</button>
          </div>
        </div>
      </div>
      {keyStatus ? <p className="small muted">Free-tier keys present: {keyStatus.text.map((entry) => `${entry.name}${entry.configured ? '' : ' (missing)'}`).join(', ')} · search: {keyStatus.search.map((entry) => `${entry.name}${entry.configured ? '' : ' (missing)'}`).join(', ')}</p> : null}
      <div className="table-wrap"><table>
        <thead><tr><th>AI unit</th><th>Free tier</th><th>Set</th></tr></thead>
        <tbody>{UNITS.map((unit) => <tr key={unit}>
          <td>{AI_UNIT_LABELS[unit]}</td>
          <td><span className={`pill ${freeOn(unit) ? 'pill-success' : 'pill-pending'}`}>{freeOn(unit) ? 'active' : controls.find((row) => row.unit === unit)?.free_status ?? 'locked'}</span></td>
          <td><div className="form-actions">
            <button className="button button-secondary" type="button" disabled={busy || freeOn(unit)} onClick={() => setFreeUnit(unit, 'active')}>Use free keys</button>
            <button className="button button-secondary" type="button" disabled={busy || !freeOn(unit)} onClick={() => setFreeUnit(unit, 'inactive')}>Stop free tier</button>
          </div></td>
        </tr>)}</tbody>
      </table></div>
      <p className="small muted">Free-tier previews stay rate-limited (5 per account per hour) and every paid feature still costs its credits — this switch only decides whose provider quota pays the cost.</p>
    </section>

    <section className="card" id="ai-reserve-tier">
      <div className="card-heading-row"><div><span className="eyebrow">TIER 2 · MEASURED COST · MONTHLY BUDGET</span><h2>AI reserve budget</h2></div><Icon name="credits" className="card-heading-icon" /></div>
      <div className="notice notice-secondary"><strong>Silent reserve for when the free quota is exhausted.</strong><p className="small">A unit served by the reserve is budget-counted at its measured cost; the visitor still pays the same credits and sees no difference. Activation stays fail-closed: a passed measured-cost spike, recorded evidence, and a positive budget are required; the credit tariff (1 credit up to $0.35, 2 credits to $0.75) is recomputed by the database, never entered by hand. Translate also requires its reviewed layout sample.</p></div>
      <div className="form-row">
        <div className="field">
          <label htmlFor="ai-reserve-enabled">Reserve tier (master switch)</label>
          <div className="form-actions">
            <span className={`pill ${reserveEnabled ? 'pill-success' : 'pill-pending'}`}>{reserveEnabled ? 'ENABLED' : 'DISABLED'}</span>
            <button className={`button ${reserveEnabled ? 'button-secondary' : 'button-primary'}`} type="button" disabled={busy} onClick={() => saveToggle('ai_reserve_enabled', !reserveEnabled)}>{reserveEnabled ? 'Turn reserve off' : 'Turn reserve on'}</button>
          </div>
        </div>
        <div className="field"><label htmlFor="ai-budget">Monthly AI budget (USD)</label>
          <div className="form-actions"><input id="ai-budget" type="number" min="0" step="0.01" value={budget} onChange={(event) => setBudget(event.target.value)} /><button className="button button-secondary" type="button" onClick={saveBudget} disabled={busy}>Save budget</button></div>
        </div>
      </div>
      {controls.length ? <div className="table-wrap"><table>
        <thead><tr><th>AI unit</th><th>Status</th><th>Spike</th><th>Measured $/unit</th><th>Credits</th><th>Unit budget</th><th>Pass coverage</th><th>Set</th></tr></thead>
        <tbody>{controls.filter((row) => UNITS.includes(row.unit)).map((row) => {
          const form = forms[row.unit] ?? { measuredCost: row.measured_cost_usd !== null && row.measured_cost_usd !== undefined ? String(row.measured_cost_usd) : '', unitBudget: row.monthly_budget_usd !== null && row.monthly_budget_usd !== undefined ? String(row.monthly_budget_usd) : '' };
          const canActivate = row.spike_status === 'passed' && row.measured_cost_usd !== null && Number(row.monthly_budget_usd ?? 0) > 0;
          return <tr key={row.unit}>
            <td>{AI_UNIT_LABELS[row.unit] ?? row.unit}</td>
            <td><span className={`pill ${row.status === 'active' ? 'pill-success' : 'pill-pending'}`}>{row.status}</span></td>
            <td>{row.spike_status}</td>
            <td>{row.measured_cost_usd ?? '—'}</td>
            <td>{row.credit_cost ?? '—'}</td>
            <td>{row.monthly_budget_usd ?? '—'}</td>
            <td><small>{passCoverage(row.unit)}</small></td>
            <td>
              <div className="form-row" style={{ gap: 6 }}>
                <input aria-label={`Measured cost for ${row.unit}`} placeholder="$/unit" value={form.measuredCost} style={{ width: 90 }}
                  onChange={(event) => setForms({ ...forms, [row.unit]: { ...form, measuredCost: event.target.value } })} />
                <input aria-label={`Budget for ${row.unit}`} placeholder="budget $" value={form.unitBudget} style={{ width: 90 }}
                  onChange={(event) => setForms({ ...forms, [row.unit]: { ...form, unitBudget: event.target.value } })} />
                {row.unit === 'translate_block' ? <label className="checkbox-row" style={{ gap: 4 }}>
                  <input type="checkbox" aria-label="Layout sample reviewed for translate" checked={Boolean(form.layoutReviewed) || row.evidence?.layout_sample_reviewed === 'true'}
                    onChange={(event) => setForms({ ...forms, [row.unit]: { ...form, layoutReviewed: event.target.checked } })} />
                  <small>layout sample reviewed</small>
                </label> : null}
                <button className="button button-secondary" type="button" disabled={busy || !canActivate} onClick={() => setUnit(row.unit, 'active')}>Activate</button>
                <button className="button button-secondary" type="button" disabled={busy} onClick={() => setUnit(row.unit, 'inactive')}>Deactivate</button>
              </div>
            </td>
          </tr>;
        })}</tbody>
      </table></div> : <div className="notice">No provider unit controls are seeded yet.</div>}
      <p className="small muted">Pass caps per period (credits fall back when a cap is exhausted): job-search translate 6 blocks/30d · student translate 10 blocks/90d · general translate 20 blocks/90d · student plagiarism 15 · student essays 15 · student paraphrase 15 · student grammar 30 · student summary/flashcard/test 30 combined · general plagiarism 20 · general essays 20 · general grammar 50 · general AI generations combined 50.</p>
    </section>
  </>;
}

function passCoverage(unit: string): string {
  const output = paidOutputForTool(unit);
  if (!output) return '—';
  const labels: Record<string, string> = {
    'job-search-pass': 'Job-Search',
    'student-pass': 'Student',
    'general-pass': 'General',
    'seller-pro': 'Seller Pro',
  };
  return output.allowedPasses.map((pass) => labels[pass] ?? pass).join(', ') || 'credits only';
}
