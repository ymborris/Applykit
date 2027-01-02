'use client';

import Link from 'next/link';
import { useState } from 'react';
import { calculateMargin, formatMoney, MarginInputError, type CurrencyCode, type MarginInput, type MarginResult } from '@/lib/niche-calculator';
import type { NicheReportSet, PlannerProgress, PlannerTask, PlannerWeek, SavedPlanner } from '@/lib/niche-types';

type Props = {
  report: NicheReportSet;
  planners: SavedPlanner[];
  selectedNicheId: string;
  onSelect: (nicheId: string) => void;
  onChange: (nicheId: string, planner: PlannerProgress) => void;
  onSave: (nicheId: string) => Promise<void>;
  onExport: () => Promise<void>;
  saving: boolean;
  exporting: boolean;
};

const emptyMargin: MarginInput = {
  supplierCost: 0, shipping: 0, platformFeePercent: 0, otherVariableCosts: 0,
  fixedCosts: 0, targetMarginPercent: 0, price: 0,
};

function Badge({ children }: { children: string }) {
  return <span className="pill">{children}</span>;
}

export function NichePlannerWorkspace({ report, planners, selectedNicheId, onSelect, onChange, onSave, onExport, saving, exporting }: Props) {
  const niche = report.niches.find((item) => item.id === selectedNicheId) ?? report.niches[0];
  const saved = planners.find((item) => item.nicheId === niche.id);
  const planner = saved?.planner ?? niche.plannerTemplate;
  const [margin, setMargin] = useState<MarginInput>(emptyMargin);
  const [marginResult, setMarginResult] = useState<MarginResult | null>(null);
  const [marginError, setMarginError] = useState('');
  const [currency, setCurrency] = useState<CurrencyCode>(report.constraints.country === 'CM' ? 'XAF' : 'USD');

  function updateTask(index: number, patch: Partial<PlannerTask>) {
    onChange(niche.id, { ...planner, daily: planner.daily.map((task, taskIndex) => taskIndex === index ? { ...task, ...patch } : task) });
  }
  function updateWeek(index: number, patch: Partial<PlannerWeek>) {
    onChange(niche.id, { ...planner, weekly: planner.weekly.map((week, weekIndex) => weekIndex === index ? { ...week, ...patch } : week) });
  }
  function calculate() {
    setMarginError('');
    try { setMarginResult(calculateMargin(margin)); }
    catch (caught) {
      setMarginResult(null);
      setMarginError(caught instanceof MarginInputError ? caught.message : 'Check the calculator inputs.');
    }
  }
  function marginField(key: keyof MarginInput, label: string, step = '0.01') {
    return <div className="field"><label htmlFor={`margin-${niche.id}-${key}`}>{label}</label><input id={`margin-${niche.id}-${key}`} type="number" min="0" step={step} value={margin[key]} onChange={(event) => { setMargin((current) => ({ ...current, [key]: Number(event.target.value) })); setMarginResult(null); }} /></div>;
  }

  return <section id="launch-workspace" className="card niche-planner-workspace">
    <div className="section-heading"><div><span className="eyebrow">UNLOCKED LAUNCH WORKSPACE</span><h2>Plan, calculate, and save</h2></div><Badge>Editorial + your inputs</Badge></div>
    <div className="tool-tabs" aria-label="Choose niche planner">
      {report.niches.map((item) => <button key={item.id} type="button" className={`button button-small ${item.id === niche.id ? 'button-primary' : 'button-secondary'}`} onClick={() => onSelect(item.id)}>#{item.rank} {item.title}</button>)}
    </div>
    <p className="small muted">Planner progress is saved per ApplyKit account for {niche.title}. Metrics stay blank until you enter observed values.</p>

    <div className="grid-2">
      <section className="card">
        <h3>Margin calculator</h3>
        <p className="small muted">User-entered costs only. No supplier quote, marketplace fee, or sales forecast is assumed.</p>
        <div className="field"><label htmlFor={`margin-currency-${niche.id}`}>Currency</label><select id={`margin-currency-${niche.id}`} value={currency} onChange={(event) => { setCurrency(event.target.value as CurrencyCode); setMarginResult(null); }}><option value="XAF">XAF (FCFA)</option><option value="USD">USD ($)</option><option value="EUR">EUR (€)</option><option value="GBP">GBP (£)</option></select></div>
        <div className="form-row">{marginField('supplierCost', 'Supplier cost')}{marginField('shipping', 'Shipping')}</div>
        <div className="form-row">{marginField('platformFeePercent', 'Platform fee (%)')}{marginField('otherVariableCosts', 'Other variable costs')}</div>
        <div className="form-row">{marginField('fixedCosts', 'Fixed costs')}{marginField('targetMarginPercent', 'Target margin (%)')}</div>
        {marginField('price', 'Test price')}
        {marginError ? <div className="notice notice-error" role="alert">{marginError}</div> : null}
        <div className="form-actions"><button type="button" className="button button-secondary" onClick={calculate}>Calculate price and break-even</button></div>
        {marginResult ? <div className="research-result"><div className="research-metrics"><div className="research-metric"><span>Suggested price</span><strong>{formatMoney(marginResult.suggestedPrice, currency)}</strong></div><div className="research-metric"><span>Break-even units</span><strong>{marginResult.breakEvenUnits ?? 'Not reachable'}</strong></div></div><p className="small">Contribution at test price: <strong>{formatMoney(marginResult.contributionPerUnit, currency)}</strong> · margin: <strong>{marginResult.marginPercent.toFixed(1)}%</strong></p><p className="small muted">Suggested price uses your target margin and fee percentage. Review actual supplier and platform terms before using it.</p></div> : null}
      </section>
      <section className="card">
        <h3>Platform / supplier review</h3>
        <p className="small muted">Dates are editorial record dates, not live verification. Re-check official terms before publishing.</p>
        <ul className="file-list">{niche.platformComparison.map((platform) => <li key={platform.name}><span>{platform.name}</span><span>{platform.lastCheckedDate} · {platform.reason}</span></li>)}</ul>
        <ul className="file-list">{niche.supplierComparison.map((supplier) => <li key={supplier.name}><span>{supplier.name}</span><span>{supplier.lastCheckedDate || 'Not checked'} · {supplier.note}</span>{supplier.url ? <Link href={supplier.url} target={supplier.url.startsWith('http') ? '_blank' : undefined} rel="noreferrer">Review link</Link> : null}</li>)}</ul>
      </section>
    </div>

    <div className="divider" />
    <div className="section-heading"><div><h3>Daily 7-day validation sprint</h3><p className="small muted">Check tasks off as you complete them. Each action opens the relevant ApplyKit tool.</p></div><Badge>Saved per account</Badge></div>
    <ol className="planner-task-list">{planner.daily.map((task, index) => <li key={task.id} className="planner-task">
      <label className="checkbox-row"><input type="checkbox" checked={task.done} onChange={(event) => updateTask(index, { done: event.target.checked })} /><strong>Day {index + 1}: {task.title}</strong></label>
      <p className="small">{task.description}</p>
      <Link className="button button-secondary button-small" href={task.toolHref}>{task.toolLabel}</Link>
      <div className="field"><label htmlFor={`planner-note-${niche.id}-${task.id}`}>Notes</label><textarea id={`planner-note-${niche.id}-${task.id}`} rows={2} value={task.notes} onChange={(event) => updateTask(index, { notes: event.target.value })} placeholder="Observed result, question, or next action" /></div>
    </li>)}</ol>

    <div className="divider" />
    <h3>Weekly operating planner — Weeks 1–4</h3>
    <div className="weekly-planner-grid">{planner.weekly.map((week, index) => <section className="card planner-week" key={week.week}>
      <div className="section-heading"><h4>Week {week.week}</h4><label className="checkbox-row"><input type="checkbox" checked={week.done} onChange={(event) => updateWeek(index, { done: event.target.checked })} /> Complete</label></div>
      <div className="field"><label htmlFor={`publish-${niche.id}-${week.week}`}>Publish rhythm</label><textarea id={`publish-${niche.id}-${week.week}`} rows={2} value={week.publishRhythm} onChange={(event) => updateWeek(index, { publishRhythm: event.target.value })} /></div>
      <div className="field"><label htmlFor={`engagement-${niche.id}-${week.week}`}>Engagement</label><textarea id={`engagement-${niche.id}-${week.week}`} rows={2} value={week.engagement} onChange={(event) => updateWeek(index, { engagement: event.target.value })} /></div>
      <div className="form-row">{(['views', 'saves', 'clicks', 'sales'] as const).map((metric) => <div className="field" key={metric}><label htmlFor={`metric-${niche.id}-${week.week}-${metric}`}>{metric[0].toUpperCase() + metric.slice(1)} (observed)</label><input id={`metric-${niche.id}-${week.week}-${metric}`} type="number" min="0" step="1" value={week.metrics[metric]} onChange={(event) => updateWeek(index, { metrics: { ...week.metrics, [metric]: event.target.value } })} placeholder="—" /></div>)}</div>
      <div className="field"><label htmlFor={`adjust-${niche.id}-${week.week}`}>Keyword / price adjustment</label><textarea id={`adjust-${niche.id}-${week.week}`} rows={2} value={week.keywordPriceAdjustment} onChange={(event) => updateWeek(index, { keywordPriceAdjustment: event.target.value })} /></div>
      <div className="field"><label htmlFor={`reorder-${niche.id}-${week.week}`}>Reorder winner</label><textarea id={`reorder-${niche.id}-${week.week}`} rows={2} value={week.reorderWinner} onChange={(event) => updateWeek(index, { reorderWinner: event.target.value })} /></div>
    </section>)}</div>

    <div className="card launch-board-card">
      <h3>Launch board</h3>
      <p className="small muted">Move the board only when the corresponding work is real: Idea → Validating → Listed → Selling.</p>
      <div className="field"><label htmlFor={`launch-status-${niche.id}`}>Status</label><select id={`launch-status-${niche.id}`} value={planner.launchBoard.status} onChange={(event) => onChange(niche.id, { ...planner, launchBoard: { status: event.target.value as PlannerProgress['launchBoard']['status'], updatedAt: new Date().toISOString() } })}><option>Idea</option><option>Validating</option><option>Listed</option><option>Selling</option></select></div>
    </div>
    <div className="form-actions"><button type="button" className="button button-primary" disabled={saving || exporting} onClick={() => void onSave(niche.id)}>{saving ? 'Saving planner…' : 'Save planner to account'}</button><button type="button" className="button button-secondary" disabled={saving || exporting} onClick={() => void onExport()}>{exporting ? 'Saving and exporting…' : 'Export Launch Pack PDF'}</button></div>
  </section>;
}
