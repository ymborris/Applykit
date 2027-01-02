'use client';

import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';

type Props = { client: SupabaseClient };

type Promotion = {
  id: string;
  kind: 'discount' | 'banner';
  label: string;
  percent: number;
  days: number | null;
  ends_at: string | null;
  active: boolean;
  created_at: string;
};

type Draft = { kind: 'discount' | 'banner'; label: string; percent: string; days: string };

/**
 * Founder-facing promotions manager: active discount codes and banners are
 * listed with their windows, and each can be edited or deleted. Creating a
 * discount (or banner) accepts a number of days or an infinite window.
 * The checkout RPC applies the best active discount server-side, so the
 * display, the purchase row, and the PayPal order always agree.
 */
export function AdminPromotions({ client }: Props) {
  const [rows, setRows] = useState<Promotion[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [draft, setDraft] = useState<Draft>({ kind: 'discount', label: '', percent: '10', days: '' });
  const [edits, setEdits] = useState<Record<string, { label: string; percent: string; days: string; active: boolean }>>({});
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const { data, error } = await client.from('promotions').select('*').order('created_at', { ascending: false });
        if (!active) return;
        if (error) { setError('Promotions could not be loaded. Apply migration 000022 first.'); setLoaded(true); return; }
        setRows((data ?? []) as Promotion[]);
        setLoaded(true);
      } catch {
        if (active) { setError('Promotions could not be loaded. Apply migration 000022 first.'); setLoaded(true); }
      }
    })();
    return () => { active = false; };
  }, [client, notice]);

  function stateOf(row: Promotion): { label: string; className: string } {
    if (!row.active) return { label: 'OFF', className: 'pill pill-pending' };
    if (!row.ends_at) return { label: 'ACTIVE · INFINITE', className: 'pill pill-success' };
    const ends = new Date(row.ends_at).getTime();
    if (ends <= Date.now()) return { label: 'EXPIRED', className: 'pill pill-pending' };
    const days = Math.ceil((ends - Date.now()) / (24 * 60 * 60 * 1000));
    return { label: `ACTIVE · ${days}d left`, className: 'pill pill-success' };
  }

  async function create() {
    setError(''); setNotice('');
    const percent = draft.kind === 'banner' ? 0 : Math.floor(Number(draft.percent));
    const days = draft.days.trim() === '' ? null : Math.floor(Number(draft.days));
    if (draft.kind === 'discount' && (!Number.isFinite(percent) || percent < 0 || percent > 50)) {
      setError('Discount percent must be a whole number between 0 and 50.'); return;
    }
    if (days !== null && (!Number.isFinite(days) || days <= 0 || days > 3650)) {
      setError('Days must be a positive whole number, or empty for infinite.'); return;
    }
    setBusy(true);
    try {
      const { error: rpcError } = await client.rpc('create_promotion', { p_kind: draft.kind, p_label: draft.label.trim(), p_percent: percent, p_days: days });
      if (rpcError) setError(rpcError.message);
      else setNotice(`${draft.kind === 'discount' ? 'Discount' : 'Banner'} created${days === null ? ' (infinite)' : ` for ${days} day${days === 1 ? '' : 's'}`}.`);
    } finally { setBusy(false); }
  }

  async function saveEdit(row: Promotion) {
    const edit = edits[row.id];
    if (!edit) return;
    setError(''); setNotice('');
    const percent = row.kind === 'banner' ? 0 : Math.floor(Number(edit.percent));
    const days = edit.days.trim() === '' ? null : Math.floor(Number(edit.days));
    if (row.kind === 'discount' && (!Number.isFinite(percent) || percent < 0 || percent > 50)) {
      setError('Discount percent must be a whole number between 0 and 50.'); return;
    }
    if (days !== null && (!Number.isFinite(days) || days <= 0 || days > 3650)) {
      setError('Days must be a positive whole number, or empty for infinite.'); return;
    }
    setBusy(true);
    try {
      const { error: rpcError } = await client.rpc('update_promotion', { p_id: row.id, p_label: edit.label.trim(), p_percent: percent, p_days: days, p_active: edit.active });
      if (rpcError) setError(rpcError.message);
      else setNotice(`${row.kind === 'discount' ? 'Discount' : 'Banner'} updated.`);
    } finally { setBusy(false); }
  }

  async function remove(row: Promotion) {
    if (!window.confirm(`Delete this ${row.kind} permanently? This cannot be undone.`)) return;
    setError(''); setNotice('');
    setBusy(true);
    try {
      const { error: rpcError } = await client.rpc('delete_promotion', { p_id: row.id });
      if (rpcError) setError(rpcError.message);
      else setNotice(`${row.kind === 'discount' ? 'Discount' : 'Banner'} deleted.`);
    } finally { setBusy(false); }
  }

  return <section className="card" id="promotions">
    <h2>Promotions — discount codes &amp; banners</h2>
    <p className="small">Active discounts apply automatically at checkout (the best active percentage wins); banners show on the pricing page. Each promotion runs for a set number of days or infinitely. Deleting is permanent.</p>
    {error ? <div className="notice notice-error" role="alert">{error}</div> : null}
    {notice ? <div className="notice notice-success" role="status">{notice}</div> : null}

    <h3>Create</h3>
    <div className="form-row">
      <div className="field"><label htmlFor="promo-kind">Type</label>
        <select id="promo-kind" value={draft.kind} onChange={(event) => setDraft({ ...draft, kind: event.target.value as Draft['kind'] })}>
          <option value="discount">Discount (checkout %)</option>
          <option value="banner">Banner (pricing page text)</option>
        </select>
      </div>
      <div className="field"><label htmlFor="promo-label">{draft.kind === 'banner' ? 'Banner text' : 'Discount name / code'}</label>
        <input id="promo-label" value={draft.label} onChange={(event) => setDraft({ ...draft, label: event.target.value })} maxLength={300} placeholder={draft.kind === 'banner' ? 'New Year sale — 20% off everything!' : 'SPRING20'} />
      </div>
      <div className="field"><label htmlFor="promo-percent">Percent {draft.kind === 'banner' ? '(banners do not change prices)' : ''}</label>
        <input id="promo-percent" type="number" min="0" max="50" value={draft.kind === 'banner' ? '0' : draft.percent} disabled={draft.kind === 'banner'} onChange={(event) => setDraft({ ...draft, percent: event.target.value })} />
      </div>
      <div className="field"><label htmlFor="promo-days">Days (empty = infinite)</label>
        <input id="promo-days" type="number" min="1" max="3650" value={draft.days} onChange={(event) => setDraft({ ...draft, days: event.target.value })} placeholder="e.g. 14, or empty for infinite" />
      </div>
    </div>
    <div className="form-actions"><button className="button button-primary" type="button" disabled={busy || !draft.label.trim()} onClick={create}>Create promotion</button></div>

    <h3>All promotions</h3>
    {!loaded ? <p className="small muted">Loading…</p> : rows.length === 0 ? <p className="small muted">No promotions yet. Create a discount or banner above.</p> : <div className="table-wrap"><table>
      <thead><tr><th>Type</th><th>Label</th><th>%</th><th>Window</th><th>Status</th><th>Manage</th></tr></thead>
      <tbody>{rows.map((row) => {
        const state = stateOf(row);
        const edit = edits[row.id] ?? { label: row.label, percent: String(row.percent), days: row.days === null ? '' : String(row.days), active: row.active };
        return <tr key={row.id}>
          <td>{row.kind === 'discount' ? 'Discount' : 'Banner'}</td>
          <td><input aria-label={`Edit label of ${row.kind}`} value={edit.label} maxLength={300} onChange={(event) => setEdits({ ...edits, [row.id]: { ...edit, label: event.target.value } })} /></td>
          <td>{row.kind === 'discount' ? <input aria-label="Edit percent" type="number" min="0" max="50" value={edit.percent} onChange={(event) => setEdits({ ...edits, [row.id]: { ...edit, percent: event.target.value } })} /> : '—'}</td>
          <td><input aria-label="Edit days (empty for infinite)" type="number" min="1" max="3650" value={edit.days} placeholder="infinite" onChange={(event) => setEdits({ ...edits, [row.id]: { ...edit, days: event.target.value } })} /></td>
          <td><span className={state.className}>{state.label}</span></td>
          <td>
            <label className="checkbox-row"><input type="checkbox" checked={edit.active} onChange={(event) => setEdits({ ...edits, [row.id]: { ...edit, active: event.target.checked } })} /> On</label>
            <div className="form-actions">
              <button className="button button-secondary" type="button" disabled={busy} onClick={() => saveEdit(row)}>Save</button>
              <button className="button button-secondary" type="button" disabled={busy} onClick={() => remove(row)}>Delete</button>
            </div>
          </td>
        </tr>;
      })}</tbody>
    </table></div>}
  </section>;
}
