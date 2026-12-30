'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { PaidExportButton } from '@/components/paid-export-button';
import { downloadBlob } from '@/lib/image';
import { createSellerKeywordReportPdf } from '@/lib/seller-report';
import {
  analyzeListingText,
  calculateSellerEconomics,
  experimentToCsv,
  reviewInsights,
  SELLER_FEE_PRESETS,
  validateExperimentVariant,
  type ExperimentVariant,
  type SellerPlatform,
} from '@/lib/seller-tools';
import { useSupabaseSession } from '@/lib/use-supabase-session';

export type SellerAdditionTab = 'fees' | 'audit' | 'reviews' | 'experiments';

const emptyEconomics = { salePrice: '', listingFee: '', transactionFeePercent: '', processingFeePercent: '', processingFixedFee: '', shippingCost: '', supplierCost: '', advertisingCost: '', fixedCost: '' };
type EconomicsForm = typeof emptyEconomics;

function numberField(value: string) {
  if (value.trim() === '') throw new Error('Enter every fee and cost field before calculating.');
  return Number(value);
}

function FeeCalculator() {
  const [platform, setPlatform] = useState<SellerPlatform>('etsy');
  const [form, setForm] = useState<EconomicsForm>({ ...emptyEconomics, listingFee: '0.20', transactionFeePercent: '6.5', processingFeePercent: '3', processingFixedFee: '0.25' });
  const [result, setResult] = useState<ReturnType<typeof calculateSellerEconomics> | null>(null);
  const [error, setError] = useState('');
  const preset = SELLER_FEE_PRESETS.find((item) => item.platform === platform)!;

  function choosePreset(next: SellerPlatform) {
    const selected = SELLER_FEE_PRESETS.find((item) => item.platform === next)!;
    setPlatform(next); setResult(null); setError('');
    setForm({
      ...emptyEconomics,
      listingFee: selected.listingFee?.toString() ?? '',
      transactionFeePercent: selected.transactionFeePercent?.toString() ?? '',
      processingFeePercent: selected.processingFeePercent?.toString() ?? '',
      processingFixedFee: selected.processingFixedFee?.toString() ?? '',
    });
  }

  function update(field: keyof EconomicsForm, value: string) {
    setForm((current) => ({ ...current, [field]: value })); setResult(null); setError('');
  }

  function calculate() {
    try {
      setResult(calculateSellerEconomics({
        salePrice: numberField(form.salePrice), listingFee: numberField(form.listingFee),
        transactionFeePercent: numberField(form.transactionFeePercent), processingFeePercent: numberField(form.processingFeePercent),
        processingFixedFee: numberField(form.processingFixedFee), shippingCost: numberField(form.shippingCost),
        supplierCost: numberField(form.supplierCost), advertisingCost: numberField(form.advertisingCost), fixedCost: numberField(form.fixedCost || '0'),
      }));
      setError('');
    } catch (caught) { setResult(null); setError(caught instanceof Error ? caught.message : 'Check the fee inputs.'); }
  }

  const fields: Array<{ key: keyof EconomicsForm; label: string }> = [
    { key: 'salePrice', label: 'Sale price (USD)' }, { key: 'listingFee', label: 'Listing fee' },
    { key: 'transactionFeePercent', label: 'Transaction fee %' }, { key: 'processingFeePercent', label: 'Processing fee %' },
    { key: 'processingFixedFee', label: 'Fixed processing fee' }, { key: 'shippingCost', label: 'Shipping cost' },
    { key: 'supplierCost', label: 'Supplier / product cost' }, { key: 'advertisingCost', label: 'Advertising cost / unit' },
    { key: 'fixedCost', label: 'Fixed monthly cost (optional)' },
  ];

  return <section className="card">
    <span className="eyebrow">FREE · USER INPUTS</span><h2>Fee &amp; profit calculator</h2>
    <p className="small muted">Calculate break-even units and per-unit profit from your own price and costs. No sales, revenue, or demand estimate is made.</p>
    <div className="field"><label htmlFor="seller-fee-preset">Marketplace preset</label><select id="seller-fee-preset" value={platform} onChange={(event) => choosePreset(event.target.value as SellerPlatform)}>{SELLER_FEE_PRESETS.map((item) => <option key={item.platform} value={item.platform}>{item.label}</option>)}</select></div>
    <p className="small"><strong>Source:</strong> {preset.source} <strong>Last verified:</strong> {preset.lastVerifiedDate || 'not verified'}. {preset.verified ? 'Reference only; recheck current terms.' : 'Numeric preset unavailable; enter your own verified terms.'}</p>
    <div className="form-row">{fields.map((field) => <div className="field" key={field.key}><label htmlFor={`fee-${field.key}`}>{field.label}</label><input id={`fee-${field.key}`} type="number" min="0" step="any" value={form[field.key]} onChange={(event) => update(field.key, event.target.value)} /></div>)}</div>
    {error ? <div className="notice notice-error" role="alert">{error}</div> : null}
    <div className="form-actions"><button className="button button-primary" type="button" onClick={calculate}>Calculate profit &amp; break-even</button></div>
    {result ? <div className="research-result"><div className="research-metrics"><div className="research-metric"><span>Profit / unit</span><strong>${result.profitPerUnit.toFixed(2)}</strong></div><div className="research-metric"><span>Break-even units</span><strong>{result.breakEvenUnits ?? 'No positive break-even'}</strong></div><div className="research-metric"><span>Total variable cost</span><strong>${result.totalVariableCost.toFixed(2)}</strong></div><div className="research-metric"><span>After fixed cost / unit</span><strong>${result.netAfterFixedCost.toFixed(2)}</strong></div></div><p className="small muted">Break-even sale price at current variable rates: {result.breakEvenSalePrice === null ? 'not attainable at these percentage fees' : `$${result.breakEvenSalePrice.toFixed(2)}`}. Review taxes, refunds, and actual marketplace terms.</p></div> : null}
  </section>;
}

function ListingAuditTool() {
  const [listing, setListing] = useState('');
  const [themes, setThemes] = useState('');
  const [analysis, setAnalysis] = useState<ReturnType<typeof analyzeListingText> | null>(null);
  const [error, setError] = useState('');
  function run() {
    try { setAnalysis(analyzeListingText(listing, themes)); setError(''); }
    catch (caught) { setAnalysis(null); setError(caught instanceof Error ? caught.message : 'Could not analyze the draft.'); }
  }
  return <section className="card">
    <span className="eyebrow">FREE · BASIC DRAFT REVIEW</span><h2>Listing Audit + Tag Analyzer</h2>
    <p className="small muted">Use your own draft and optional niche themes or pasted competitor text. <strong>Not search volume or demand.</strong></p>
    <div className="field"><label htmlFor="audit-listing">Listing draft</label><textarea id="audit-listing" rows={8} value={listing} onChange={(event) => { setListing(event.target.value); setAnalysis(null); }} /></div>
    <div className="field"><label htmlFor="audit-themes">Niche themes / pasted competitor phrases</label><textarea id="audit-themes" rows={4} value={themes} onChange={(event) => { setThemes(event.target.value); setAnalysis(null); }} /></div>
    {error ? <div className="notice notice-error">{error}</div> : null}
    <div className="form-actions"><button className="button button-primary" type="button" onClick={run} disabled={!listing.trim()}>Run free listing audit</button></div>
    {analysis ? <div className="research-result"><div className="research-metrics"><div className="research-metric"><span>Words</span><strong>{analysis.wordCount}</strong></div><div className="research-metric"><span>Theme coverage</span><strong>{analysis.themeCoverage === null ? 'Add themes' : `${analysis.themeCoverage}%`}</strong></div></div><p className="small"><strong>Duplicate terms:</strong> {analysis.duplicateTerms.join(', ') || 'None'} · <strong>Missing themes:</strong> {analysis.missingThemes.join(', ') || 'None'}</p><ul className="file-list">{analysis.checklist.map((item) => <li key={item.label}><span>{item.complete ? '✓' : '○'} {item.label}</span><span>{item.complete ? 'Reviewed' : 'Check'}</span></li>)}</ul><p className="small muted">{analysis.disclaimer}</p><PaidExportButton tool="seller-keyword-report" confirmBeforeCharge revision={JSON.stringify([listing, themes, analysis])} label="Download full Seller Keyword report PDF — 1 credit" documentName="Seller Keyword report" getOutput={async () => ({ blob: await createSellerKeywordReportPdf({ listing, themes, analysis }), filename: 'applykit-seller-keyword-report.pdf' })} /></div> : null}
  </section>;
}

function ReviewInsightsTool() {
  const [reviews, setReviews] = useState('');
  const [result, setResult] = useState<ReturnType<typeof reviewInsights> | null>(null);
  return <section className="card"><span className="eyebrow">FREE · USER-PASTED REVIEWS</span><h2>Review Insights</h2><p className="small muted">Paste reviews you have permission to use. ApplyKit counts phrases only; it does not scrape reviews or invent sentiment.</p><div className="field"><label htmlFor="review-insights-input">Reviews</label><textarea id="review-insights-input" rows={10} value={reviews} onChange={(event) => { setReviews(event.target.value); setResult(null); }} placeholder={'Review 1\n\nReview 2'} /></div><div className="form-actions"><button className="button button-primary" type="button" onClick={() => setResult(reviewInsights(reviews))} disabled={!reviews.trim()}>Count review phrases</button></div>{result ? <div className="table-wrap"><table><thead><tr><th>Phrase</th><th>Count</th></tr></thead><tbody>{result.phrases.map((item) => <tr key={item.phrase}><td>{item.phrase}</td><td>{item.count}</td></tr>)}</tbody></table></div> : null}</section>;
}

const emptyVariant = { name: '', title: '', price: '', imageNote: '', startedAt: '', endedAt: '', views: '0', clicks: '0', conversions: '0' };

function ExperimentTracker() {
  const { session } = useSupabaseSession();
  const [variants, setVariants] = useState<ExperimentVariant[]>([]);
  const [form, setForm] = useState(emptyVariant);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  useEffect(() => {
    try { const saved = localStorage.getItem('applykit-seller-experiments'); if (saved) setVariants(JSON.parse(saved) as ExperimentVariant[]); } catch { /* local storage is optional */ }
  }, []);
  useEffect(() => {
    if (!session) return;
    void fetch('/api/seller/experiments', { headers: { Authorization: `Bearer ${session.access_token}` } })
      .then(async (response) => {
        if (!response.ok) return;
        const body = await response.json() as { variants?: ExperimentVariant[] };
        if (!Array.isArray(body.variants)) return;
        setVariants((current) => {
          const merged = new Map([...current, ...body.variants!].map((variant) => [variant.id, variant]));
          return [...merged.values()];
        });
      })
      .catch(() => undefined);
  }, [session]);
  function update(field: keyof typeof emptyVariant, value: string) { setForm((current) => ({ ...current, [field]: value })); setError(''); }
  function addVariant() {
    try {
      const variant = validateExperimentVariant({ id: crypto.randomUUID(), name: form.name.trim(), title: form.title.trim(), price: Number(form.price), imageNote: form.imageNote.trim(), startedAt: form.startedAt, endedAt: form.endedAt || null, metrics: { views: Number(form.views), clicks: Number(form.clicks), conversions: Number(form.conversions) } });
      const next = [...variants, variant]; setVariants(next); localStorage.setItem('applykit-seller-experiments', JSON.stringify(next)); setForm(emptyVariant); setNotice('Variant added. Save to your account to sync it.'); setError('');
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Could not add this variant.'); }
  }
  async function saveAccount() {
    if (!session) { setError('Sign in to save experiments to your account.'); return; }
    const response = await fetch('/api/seller/experiments', { method: 'PUT', headers: { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ variants }) });
    const body = await response.json().catch(() => ({})) as { error?: string };
    if (!response.ok) { setError(body.error ?? 'Could not save experiments.'); return; }
    setNotice('Experiment variants saved to your account.'); setError('');
  }
  function exportCsv() { if (variants.length) downloadBlob(new Blob([experimentToCsv(variants)], { type: 'text/csv;charset=utf-8' }), 'applykit-ab-experiments.csv'); }
  return <section className="card"><span className="eyebrow">FREE · YOUR METRICS</span><h2>A/B Experiment Tracker</h2><p className="small muted">Track variants, prices, images, dates, and your own metrics. Data stays private to your browser/account; no shop spying.</p><div className="form-row"><div className="field"><label htmlFor="variant-name">Variant name</label><input id="variant-name" value={form.name} onChange={(event) => update('name', event.target.value)} /></div><div className="field"><label htmlFor="variant-title">Title</label><input id="variant-title" value={form.title} onChange={(event) => update('title', event.target.value)} /></div></div><div className="form-row"><div className="field"><label htmlFor="variant-price">Price</label><input id="variant-price" type="number" min="0" step="any" value={form.price} onChange={(event) => update('price', event.target.value)} /></div><div className="field"><label htmlFor="variant-image">Image note</label><input id="variant-image" value={form.imageNote} onChange={(event) => update('imageNote', event.target.value)} /></div></div><div className="form-row"><div className="field"><label htmlFor="variant-start">Start date</label><input id="variant-start" type="date" value={form.startedAt} onChange={(event) => update('startedAt', event.target.value)} /></div><div className="field"><label htmlFor="variant-end">End date (optional)</label><input id="variant-end" type="date" value={form.endedAt} onChange={(event) => update('endedAt', event.target.value)} /></div></div><div className="form-row"><div className="field"><label htmlFor="variant-views">Views</label><input id="variant-views" type="number" min="0" value={form.views} onChange={(event) => update('views', event.target.value)} /></div><div className="field"><label htmlFor="variant-clicks">Clicks</label><input id="variant-clicks" type="number" min="0" value={form.clicks} onChange={(event) => update('clicks', event.target.value)} /></div><div className="field"><label htmlFor="variant-conversions">Conversions</label><input id="variant-conversions" type="number" min="0" value={form.conversions} onChange={(event) => update('conversions', event.target.value)} /></div></div>{error ? <div className="notice notice-error">{error}</div> : null}{notice ? <div className="notice notice-success">{notice}</div> : null}<div className="form-actions"><button className="button button-primary" type="button" onClick={addVariant}>Add variant</button><button className="button button-secondary" type="button" onClick={() => { void saveAccount(); }} disabled={!session}>Save to account</button><button className="button button-secondary" type="button" onClick={exportCsv} disabled={!variants.length}>Export CSV</button><Link className="button button-quiet" href="/seller/studio?tab=niche">Open Niche planner</Link></div>{variants.length ? <div className="table-wrap"><table><thead><tr><th>Variant</th><th>Title / price</th><th>Dates</th><th>Metrics</th></tr></thead><tbody>{variants.map((variant) => <tr key={variant.id}><td>{variant.name}</td><td>{variant.title} · ${variant.price.toFixed(2)}<br /><span className="small muted">{variant.imageNote}</span></td><td>{variant.startedAt} → {variant.endedAt ?? 'ongoing'}</td><td>{Object.entries(variant.metrics).map(([key, value]) => `${key}: ${value}`).join(' · ')}</td></tr>)}</tbody></table></div> : null}</section>;
}

export function SellerAdditions({ tab }: { tab: SellerAdditionTab }) {
  if (tab === 'fees') return <FeeCalculator />;
  if (tab === 'audit') return <ListingAuditTool />;
  if (tab === 'reviews') return <ReviewInsightsTool />;
  return <ExperimentTracker />;
}
