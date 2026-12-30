'use client';

import { useEffect, useState } from 'react';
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
 * Owner/admin AI controls: the founder-editable monthly AI budget (the global
 * kill-switch) and per-unit activation. Activation stays fail-closed — the
 * database RPC refuses to activate a unit without a passed measured-cost spike,
 * recorded evidence, and a positive budget.
 */
export function AdminAiControls() {
  const { client, session, checked } = useSupabaseSession();
  const [loaded, setLoaded] = useState(false);
  const [available, setAvailable] = useState(true);
  const [controls, setControls] = useState<ProviderControl[]>([]);
  const [budget, setBudget] = useState<string>('');
  const [budgetDefault, setBudgetDefault] = useState('');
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
        const controlsResult = await client.from('provider_unit_controls').select('unit,status,spike_status,measured_cost_usd,credit_cost,monthly_budget_usd,evidence');
        const budgetResult = await client.rpc('get_ai_budget_settings');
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
        setAvailable(true);
        setLoaded(true);
      } catch (caught) {
        if (active) { setError(caught instanceof Error ? caught.message : 'AI controls could not be loaded.'); setLoaded(true); }
      }
    }
    void load();
    return () => { active = false; };
  }, [client, session, notice]);

  async function saveBudget() {
    setError(''); setNotice('');
    const value = Number(budget);
    if (!Number.isFinite(value) || value < 0) { setError('Enter a non-negative monthly AI budget.'); return; }
    setBusy(true);
    try {
      const { error: rpcError } = await client!.rpc('set_ai_budget_settings', { p_monthly_budget_usd: value });
      if (rpcError) setError(rpcError.message);
      else setNotice(`Monthly AI budget saved: $${value}. A spent budget switches paid AI tools to their free deterministic versions instead of blocking users.`);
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
          ? `${AI_UNIT_LABELS[unit] ?? unit} activated at ${result?.creditCost ?? '?'} credit(s) per unit.`
          : `${AI_UNIT_LABELS[unit] ?? unit} set to ${status}.`);
        const refresh = await client!.from('provider_unit_controls').select('unit,status,spike_status,measured_cost_usd,credit_cost,monthly_budget_usd,evidence');
        if (!refresh.error) setControls((refresh.data ?? []) as ProviderControl[]);
      }
    } finally { setBusy(false); }
  }

  if (!loaded) return <section className="card" id="ai-controls"><h2>AI controls</h2><p className="small muted">Loading AI controls…</p></section>;
  if (!available) {
    return <section className="card" id="ai-controls"><h2>AI controls</h2>
      <div className="notice notice-warning"><strong>AI control tables are not migrated yet.</strong>
        <p className="small">Migration <code>20261228000018_ai_generation_unlock.sql</code> is local-only in this workspace. Apply it to the ApplyKit project later with separate approval; paid AI features stay unavailable until then.</p>
      </div>
    </section>;
  }

  return <section className="card" id="ai-controls">
    <h2>AI controls</h2>
    <p className="small">Monthly AI budget: the platform-wide spend cap across every AI unit. When the cap is reached, paid AI tools automatically switch to their free deterministic versions instead of blocking users. Default: <strong>{budgetDefault || '25'}</strong> USD per calendar month.</p>
    <div className="form-row">
      <div className="field"><label htmlFor="ai-budget">Monthly AI budget (USD)</label><input id="ai-budget" type="number" min="0" step="any" value={budget} onChange={(event) => setBudget(event.target.value)} /></div>
      <div className="field"><label>&nbsp;</label><button className="button button-primary" type="button" onClick={() => { void saveBudget(); }} disabled={busy || !client}>Save budget</button></div>
    </div>
    {keyStatus ? <div className="notice notice-secondary" style={{ marginTop: 12 }} role="status">
      <strong>Provider keys (status only — values are never displayed)</strong>
      <p className="small">
        Text AI: {[...keyStatus.text, ...keyStatus.translate, ...keyStatus.search].map((provider) => (
          <span key={provider.name} style={{ marginRight: 12 }}>
            {provider.name}: <strong>{provider.configured ? 'yes' : 'no'}</strong>
          </span>
        ))}
      </p>
      <p className="small muted">Status is read server-side from the deployment runtime environment (Netlify). A missing key keeps that provider locked without affecting the others; free deterministic tools always stay available.</p>
    </div> : null}
    {error ? <div className="notice notice-error" role="alert">{error}</div> : null}
    {notice ? <div className="notice notice-success" role="status">{notice}</div> : null}
    {controls.length ? <div className="table-wrap" style={{ marginTop: 16 }}>
      <table>
        <thead><tr><th>AI unit</th><th>Status</th><th>Spike</th><th>Measured $/unit</th><th>Credits</th><th>Unit budget</th><th>Pass coverage</th><th>Set</th></tr></thead>
        <tbody>
          {controls.filter((row) => UNITS.includes(row.unit)).map((row) => {
            const form = forms[row.unit] ?? { measuredCost: row.measured_cost_usd !== null && row.measured_cost_usd !== undefined ? String(row.measured_cost_usd) : '', unitBudget: row.monthly_budget_usd !== null && row.monthly_budget_usd !== undefined ? String(row.monthly_budget_usd) : '' };
            const canActivate = row.spike_status === 'passed' && row.measured_cost_usd !== null && Number(row.monthly_budget_usd ?? 0) > 0;
            return <tr key={row.unit}>
              <td>{AI_UNIT_LABELS[row.unit] ?? row.unit}</td>
              <td><span className={`event-badge event-${row.status === 'active' ? 'success' : row.status === 'inactive' ? 'error' : 'quota'}`}>{row.status}</span></td>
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
                  <button className="button button-small button-primary" type="button" disabled={busy || !canActivate} onClick={() => { void setUnit(row.unit, 'active'); }}>Activate</button>
                  <button className="button button-small button-secondary" type="button" disabled={busy} onClick={() => { void setUnit(row.unit, 'inactive'); }}>Deactivate</button>
                </div>
              </td>
            </tr>;
          })}
        </tbody>
      </table>
    </div> : <div className="notice">No provider unit controls are seeded yet.</div>}
    <p className="small muted">Activation is refused unless the unit has a passed measured-cost spike, recorded evidence, and a positive budget; the credit tariff (1 credit up to $0.35, 2 credits to $0.75) is recomputed by the database, never entered by hand. Translate also requires its reviewed layout sample. Pass caps per period (credits fall back when a cap is exhausted): job-search translate 6 blocks/30d · student translate 10 blocks/90d · general translate 20 blocks/90d · student plagiarism 15 · student essays 15 · student paraphrase 15 · student grammar 30 · student summary/flashcard/test 30 combined · general plagiarism 20 · general essays 20 · general grammar 50 · general AI generations combined 50.</p>
  </section>;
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
