'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { LockedNicheCard, NicheReportCard } from '@/components/niche-report-card';
import { NichePlannerWorkspace } from '@/components/niche-planner';
import { SellerKeywordStudio } from '@/components/seller-keyword-studio';
import { downloadBlob } from '@/lib/image';
import { analyzeSellerKeywords, type SellerKeywordAnalysis } from '@/lib/niche-keywords';
import { mergePlanner } from '@/lib/niche-planner';
import {
  defaultNicheConstraints,
  type LockedNicheMetadata,
  type NicheBoardSummary,
  type NicheConstraints,
  type NicheReportSet,
  type NicheTeaser,
  type PlannerProgress,
  type PublicNiche,
  type SavedPlanner,
} from '@/lib/niche-types';
import { useSupabaseSession } from '@/lib/use-supabase-session';
import { isEmailAccessPass } from '@/lib/download-authorization';

type ResearchTab = 'niche' | 'keywords';

type NicheUnlockQuote = {
  quote?: boolean;
  tool?: string;
  label?: string;
  reportKey?: string;
  report?: NicheReportSet;
  alreadyUnlocked?: boolean;
  cached?: boolean;
  authorizationType?: 'credit' | 'entitlement' | 'free';
  creditCost?: number;
  chargeCreditCost?: number;
  balance?: number;
  balanceAfter?: number | null;
  sufficient?: boolean;
  passType?: string | null;
};

type SellerResearchProps = {
  tab?: ResearchTab;
  onTabChange?: (tab: ResearchTab) => void;
  showTabs?: boolean;
  initialKeyword?: string;
  initialThemes?: string;
};

function isPublicNiche(niche: NicheTeaser['niches'][number]): niche is PublicNiche {
  return 'productIdeas' in niche;
}

function newIdempotencyKey() {
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `applykit-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function plannerState(report: NicheReportSet, saved: SavedPlanner[] = []): SavedPlanner[] {
  return report.niches.map((niche) => {
    const previous = saved.find((item) => item.nicheId === niche.id);
    try {
      return {
        nicheId: niche.id,
        planner: mergePlanner(niche.plannerTemplate, previous?.planner ?? null),
        updatedAt: previous?.updatedAt ?? new Date().toISOString(),
      };
    } catch {
      return { nicheId: niche.id, planner: mergePlanner(niche.plannerTemplate), updatedAt: previous?.updatedAt ?? new Date().toISOString() };
    }
  });
}

export function SellerResearch({ tab: controlledTab, onTabChange, showTabs = true, initialKeyword, initialThemes }: SellerResearchProps = {}) {
  const [internalTab, setInternalTab] = useState<ResearchTab>('niche');
  const tab = controlledTab ?? internalTab;
  function selectTab(next: ResearchTab) { setInternalTab(next); onTabChange?.(next); }

  const [constraints, setConstraints] = useState<NicheConstraints>(defaultNicheConstraints);
  const [keywordThemes, setKeywordThemes] = useState('');
  const [listingDraft, setListingDraft] = useState('');
  const [competitorText, setCompetitorText] = useState('');
  const [analysis, setAnalysis] = useState<SellerKeywordAnalysis | null>(null);
  const [customRequest, setCustomRequest] = useState('');
  const [teaser, setTeaser] = useState<NicheTeaser | null>(null);
  const [report, setReport] = useState<NicheReportSet | null>(null);
  const [planners, setPlanners] = useState<SavedPlanner[]>([]);
  const [selectedNicheId, setSelectedNicheId] = useState('');
  const [boards, setBoards] = useState<NicheBoardSummary[]>([]);
  const [boardsVersion, setBoardsVersion] = useState(0);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [unlocking, setUnlocking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [unlockQuote, setUnlockQuote] = useState<NicheUnlockQuote | null>(null);
  const { session, checked } = useSupabaseSession();
  const unlockKeyRef = useRef<{ reportKey: string; key: string } | null>(null);
  const customKeyRef = useRef<{ fingerprint: string; key: string } | null>(null);

  useEffect(() => {
    if (initialKeyword !== undefined) setConstraints((current) => ({ ...current, keyword: initialKeyword }));
    if (initialThemes !== undefined) setKeywordThemes(initialThemes);
  }, [initialKeyword, initialThemes]);

  useEffect(() => {
    if (session) return;
    setReport(null); setPlanners([]); setSelectedNicheId(''); setCompareIds([]); setBoards([]); setUnlockQuote(null);
    unlockKeyRef.current = null; customKeyRef.current = null;
  }, [session]);

  useEffect(() => {
    if (!session) return;
    let active = true;
    void fetch('/api/niche/boards', { headers: { Authorization: `Bearer ${session.access_token}` }, cache: 'no-store' }).then(async (response) => {
      if (!response.ok) return;
      const data = await response.json() as { boards?: NicheBoardSummary[] };
      if (active) setBoards(data.boards ?? []);
    }).catch(() => undefined);
    return () => { active = false; };
  }, [session, boardsVersion]);

  async function authorizedFetch(path: string, init: RequestInit = {}) {
    if (!session) throw new Error('Sign in to authorize this Launch Report. Your teaser remains available.');
    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${session.access_token}`);
    if (init.body) headers.set('Content-Type', 'application/json');
    return fetch(path, { ...init, headers, cache: 'no-store' });
  }

  async function apiFetch(path: string, init: RequestInit = {}) {
    const response = await authorizedFetch(path, init);
    const data = await response.json().catch(() => ({})) as { error?: string };
    if (!response.ok) throw new Error(data.error ?? 'The Launch Report request could not be completed.');
    return data as Record<string, unknown>;
  }

  function clearUnlocked() {
    setReport(null); setPlanners([]); setSelectedNicheId(''); setCompareIds([]); setUnlockQuote(null);
    unlockKeyRef.current = null;
  }

  function update<K extends keyof NicheConstraints>(key: K, value: NicheConstraints[K]) {
    setConstraints((current) => ({ ...current, [key]: value }));
    setError(''); setNotice(''); setTeaser(null); clearUnlocked(); unlockKeyRef.current = null; customKeyRef.current = null;
  }

  async function findNiches() {
    setLoading(true); setError(''); setNotice(''); setTeaser(null); clearUnlocked(); unlockKeyRef.current = null; customKeyRef.current = null; setAnalysis(null);
    try {
      const response = await fetch('/api/niche/teaser', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ constraints }), cache: 'no-store' });
      const data = await response.json().catch(() => ({})) as NicheTeaser & { error?: string };
      if (!response.ok) throw new Error(data.error ?? 'The niche teaser could not be created.');
      if (!Array.isArray(data.niches)) throw new Error('The niche teaser returned an invalid response.');
      setTeaser(data);
      setNotice(data.requiresAccount ? 'No direct curated match. Review the nearest categories or request a custom editorial plan.' : 'Ranked exactly three curated niches. Rank #1 is complete; #2 and #3 are redacted until unlock.');
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'The niche teaser could not be created.'); }
    finally { setLoading(false); }
  }

  async function requestCustom() {
    if (!session) { setError('Sign in to request a custom niche plan. Custom requests are account-gated and rate-limited.'); return; }
    if (!customRequest.trim()) { setError('Describe the custom niche you want ApplyKit to review.'); return; }
    const fingerprint = JSON.stringify([constraints, customRequest.trim()]);
    const key = customKeyRef.current?.fingerprint === fingerprint ? customKeyRef.current.key : newIdempotencyKey();
    customKeyRef.current = { fingerprint, key };
    setLoading(true); setError(''); setNotice(''); setTeaser(null); clearUnlocked();
    try {
      const data = await apiFetch('/api/niche/custom', { method: 'POST', body: JSON.stringify({ constraints, customRequest: customRequest.trim(), idempotencyKey: key }) }) as unknown as NicheTeaser;
      setTeaser(data);
      const remaining = data.customRequestStatus?.rateRemaining;
      setNotice(`Custom editorial fallback created from curated cards. ${remaining != null ? `${remaining} custom requests remain this hour.` : ''} No market metrics were invented.${data.customRequestStatus?.alreadyCreated ? ' This request was already recorded; no extra rate-limit slot was used.' : ''}`);
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'The custom request could not be completed.'); }
    finally { setLoading(false); }
  }

  function applyReport(payload: { report: NicheReportSet; planners?: SavedPlanner[] }) {
    if (!payload.report || !Array.isArray(payload.report.niches) || payload.report.niches.length !== 3) throw new Error('The saved Launch Report is incomplete.');
    const nextReport = payload.report;
    setReport(nextReport);
    setPlanners(plannerState(nextReport, payload.planners ?? []));
    setSelectedNicheId(nextReport.niches[0]?.id ?? '');
    setTeaser(null); setCompareIds([]); setError(''); setUnlockQuote(null);
  }

  async function loadReport(reportKey: string) {
    const data = await apiFetch(`/api/niche/reports?reportKey=${encodeURIComponent(reportKey)}`) as unknown as { report: NicheReportSet; planners: SavedPlanner[] };
    applyReport(data); setNotice('Saved Launch Report and planner progress loaded from your account.');
  }

  async function unlockReports() {
    if (!teaser || teaser.niches.length !== 3 || teaser.requiresAccount) return;
    if (!session) { setError('Sign in to review this Launch Report charge. Your #1 teaser remains available.'); return; }
    setUnlocking(true); setError(''); setNotice('');
    try {
      const key = unlockKeyRef.current?.reportKey === teaser.reportKey ? unlockKeyRef.current.key : newIdempotencyKey();
      unlockKeyRef.current = { reportKey: teaser.reportKey, key };
      const requestBody = {
        constraints: teaser.constraints, reportKey: teaser.reportKey, fallback: teaser.fallback,
        customRequest: teaser.customRequest ?? '', customRequestId: teaser.customRequestId ?? '', idempotencyKey: key,
      };
      const currentQuote = unlockQuote?.reportKey === teaser.reportKey ? unlockQuote : null;
      // An insufficient quote has not reserved anything. Let the same action
      // refresh it after the user buys credits or receives an owner grant.
      if (!currentQuote || currentQuote.sufficient === false) {
        // The first click is read-only. No report, receipt, reservation, or credit
        // is created until the user explicitly confirms the displayed quote.
        const quote = await apiFetch('/api/niche/unlock', {
          method: 'POST', body: JSON.stringify({ ...requestBody, action: 'quote' }),
        }) as unknown as NicheUnlockQuote;
        setUnlockQuote(quote);
        if (quote.alreadyUnlocked && quote.report) {
          applyReport({ report: quote.report });
          setBoardsVersion((version) => version + 1);
          setNotice('This Launch Report was already unlocked. No additional credit was charged.');
          try { await loadReport(teaser.reportKey); } catch { /* The saved report is already visible. */ }
        } else if (!quote.sufficient) {
          setError('You do not have enough credits for this Launch Report. Nothing was charged; choose credits or an active in-scope pass.');
        } else {
          setNotice('Review the Launch Report charge or included access below. No credit has been charged yet.');
        }
        return;
      }
      if (!currentQuote || currentQuote.sufficient !== true) {
        setError('Review the Launch Report quote again. Nothing was charged.');
        return;
      }
      const data = await apiFetch('/api/niche/unlock', {
        method: 'POST', body: JSON.stringify({ ...requestBody, action: 'unlock' }),
      }) as unknown as { report: NicheReportSet; planners?: SavedPlanner[]; alreadyUnlocked?: boolean };
      applyReport(data);
      setBoardsVersion((version) => version + 1);
      setNotice(data.alreadyUnlocked ? 'This Launch Report was already unlocked. No additional credit was charged.' : 'Unlocked all three Launch Reports. Your planner is ready to save.');
      try { await loadReport(teaser.reportKey); } catch { setNotice('Unlock saved. Reload your saved boards if planner progress does not appear.'); }
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'The unlock could not be completed. Check your saved boards before retrying; duplicate keys are safe.'); }
    finally { setUnlocking(false); }
  }

  async function persistPlanner(nicheId: string, planner: PlannerProgress) {
    if (!report) throw new Error('Open an unlocked Launch Report before saving a planner.');
    const data = await apiFetch('/api/niche/planner', { method: 'PUT', body: JSON.stringify({ reportKey: report.reportKey, nicheId, planner }) }) as unknown as { planner: PlannerProgress; updatedAt: string };
    const saved: SavedPlanner = { nicheId, planner: data.planner, updatedAt: data.updatedAt };
    setPlanners((current) => [...current.filter((item) => item.nicheId !== nicheId), saved]);
    return saved;
  }

  async function savePlanner(nicheId: string) {
    const current = planners.find((item) => item.nicheId === nicheId)?.planner ?? report?.niches.find((niche) => niche.id === nicheId)?.plannerTemplate;
    if (!current || !report) { setError('Open an unlocked Launch Report before saving a planner.'); return; }
    setSaving(true); setError(''); setNotice('');
    try { await persistPlanner(nicheId, current); setBoardsVersion((version) => version + 1); setNotice('Planner progress saved to your ApplyKit account.'); }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'Planner progress could not be saved.'); }
    finally { setSaving(false); }
  }

  function changePlanner(nicheId: string, planner: PlannerProgress) {
    setPlanners((current) => {
      const existing = current.find((item) => item.nicheId === nicheId);
      const next: SavedPlanner = { nicheId, planner, updatedAt: existing?.updatedAt ?? new Date().toISOString() };
      return existing ? current.map((item) => item.nicheId === nicheId ? next : item) : [...current, next];
    });
  }

  async function exportLaunchPack() {
    if (!report) {
      if (!session) setError('Sign in and unlock all three Launch Reports to export the PDF. Your #1 teaser remains free.');
      else if (teaser) setNotice('Unlock all 3 Launch Reports first. The PDF will include the full reports and saved planner.');
      else setError('Run Niche Finder and unlock a Launch Report before exporting a PDF.');
      return;
    }
    setExporting(true); setError(''); setNotice('');
    try {
      let next = [...planners];
      for (const niche of report.niches) {
        const draft = next.find((item) => item.nicheId === niche.id)?.planner ?? niche.plannerTemplate;
        const saved = await persistPlanner(niche.id, draft);
        next = [...next.filter((item) => item.nicheId !== niche.id), saved];
      }
      setPlanners(next);
      const response = await authorizedFetch(`/api/niche/export?reportKey=${encodeURIComponent(report.reportKey)}`);
      if (!response.ok) {
        const data = await response.json().catch(() => ({})) as { error?: string };
        throw new Error(data.error ?? 'The Launch Pack PDF could not be exported.');
      }
      downloadBlob(await response.blob(), `applykit-launch-pack-${report.reportKey.slice(0, 8)}.pdf`);
      setBoardsVersion((version) => version + 1);
      setNotice('Planner progress saved and Launch Pack PDF exported from your account-owned report.');
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'The Launch Pack PDF could not be exported.'); }
    finally { setExporting(false); }
  }

  function checkKeywords() {
    setError(''); setNotice('');
    if (!listingDraft.trim()) { setError('Paste your listing draft to run the free keyword check.'); return; }
    const first = report?.niches[0] ?? (teaser?.niches.find(isPublicNiche) ?? null);
    const themes = keywordThemes || (first ? `${first.title} ${first.productIdeas.join(' ')}` : constraints.keyword);
    setAnalysis(analyzeSellerKeywords(listingDraft, themes, competitorText));
    setNotice('Free deterministic keyword check complete. No search volumes or competitor counts were fetched.');
  }

  const publicFirst = teaser?.niches.find(isPublicNiche) ?? null;
  const locked = teaser?.niches.filter((niche): niche is LockedNicheMetadata => !isPublicNiche(niche)) ?? [];
  const compared = report?.niches.filter((niche) => compareIds.includes(niche.id)) ?? [];
  const activeUnlockQuote = teaser && unlockQuote?.reportKey === teaser.reportKey ? unlockQuote : null;
  const unlockCharge = activeUnlockQuote?.chargeCreditCost ?? activeUnlockQuote?.creditCost ?? 1;
  const unlockIncluded = activeUnlockQuote?.authorizationType === 'entitlement' || activeUnlockQuote?.authorizationType === 'free';
  const unlockEmailAccess = isEmailAccessPass(activeUnlockQuote?.passType);
  const unlockButtonLabel = activeUnlockQuote?.sufficient === false
    ? 'Review quote again — nothing charged'
    : unlockIncluded
      ? activeUnlockQuote?.authorizationType === 'free' ? 'Confirm owner access — unlock' : unlockEmailAccess ? 'Confirm included email access — unlock' : 'Confirm included access — unlock'
      : `Confirm unlock — ${unlockCharge} credit${unlockCharge === 1 ? '' : 's'}`;

  return <div>
    {showTabs ? <div className="tool-tabs"><button type="button" className={`button button-small ${tab === 'niche' ? 'button-primary' : 'button-secondary'}`} onClick={() => selectTab('niche')}>Niche Finder</button><button type="button" className={`button button-small ${tab === 'keywords' ? 'button-primary' : 'button-secondary'}`} onClick={() => selectTab('keywords')}>Seller Keyword Research</button></div> : null}
    <div className="notice notice-primary preview-only-note"><strong>Curated research, not live market data</strong><p className="small">No search volumes, sales counts, CPCs, trend scores, or competitor counts are shown. Fit scores and Low/Medium/High bands are editorial assessments based on your inputs.</p></div>

    {tab === 'niche' ? <>
      <section className="card niche-input-card"><h2>1. Rank your niche</h2><p className="small">Enter a keyword and constraints. ApplyKit ranks exactly three curated cards before showing the redacted teaser.</p>
        <div className="field"><label htmlFor="niche-keyword">Niche keyword</label><input id="niche-keyword" value={constraints.keyword} onChange={(event) => update('keyword', event.target.value)} placeholder="fashion, digital planner, home décor" /></div>
        <div className="form-row"><div className="field"><label htmlFor="niche-platform">Preferred platform</label><select id="niche-platform" value={constraints.platform} onChange={(event) => update('platform', event.target.value)}><option value="etsy">Etsy</option><option value="shopify">Shopify</option><option value="generic">Generic / own store</option></select></div><div className="field"><label htmlFor="niche-product-type">Business model</label><select id="niche-product-type" value={constraints.productType} onChange={(event) => update('productType', event.target.value)}><option value="physical">Physical</option><option value="digital">Digital</option><option value="pod">POD / print on demand</option></select></div></div>
        <div className="form-row"><div className="field"><label htmlFor="niche-budget">Budget band</label><select id="niche-budget" value={constraints.budget} onChange={(event) => update('budget', event.target.value)}><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select></div><div className="field"><label htmlFor="niche-time">Time available</label><select id="niche-time" value={constraints.time} onChange={(event) => update('time', event.target.value)}><option value="weekend">Weekend</option><option value="part-time">Part-time</option><option value="full-time">Full-time</option></select></div></div>
        <div className="form-row"><div className="field"><label htmlFor="niche-skills">Skills / experience</label><select id="niche-skills" value={constraints.skills} onChange={(event) => update('skills', event.target.value)}><option value="beginner">Beginner</option><option value="intermediate">Intermediate</option><option value="advanced">Advanced</option></select></div><div className="field"><label htmlFor="niche-country">Country</label><input id="niche-country" value={constraints.country} maxLength={2} onChange={(event) => update('country', event.target.value.toUpperCase())} /></div></div>
        <div className="form-row"><div className="field"><label htmlFor="niche-language">Language</label><input id="niche-language" value={constraints.language} onChange={(event) => update('language', event.target.value)} /></div><div className="field"><label htmlFor="niche-risk">Risk tolerance</label><select id="niche-risk" value={constraints.riskTolerance} onChange={(event) => update('riskTolerance', event.target.value)}><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select></div></div>
        {error ? <div className="notice notice-error" role="alert">{error}</div> : null}{notice ? <div className="notice notice-success" role="status">{notice}</div> : null}
        <div className="form-actions"><button className="button button-primary" type="button" onClick={() => void findNiches()} disabled={loading || !constraints.keyword.trim()}>{loading ? 'Ranking curated cards…' : 'Find curated niches'}</button></div>
        <div className="divider" /><h3>Custom niche request</h3><p className="small muted">Guests can run the curated teaser. Custom editorial fallback generation requires an account and is limited to five requests per hour.</p><div className="field"><label htmlFor="niche-custom-request">Describe a custom niche request</label><textarea id="niche-custom-request" value={customRequest} onChange={(event) => { setCustomRequest(event.target.value); customKeyRef.current = null; }} placeholder="A specific audience, product, or constraint to review" /></div><div className="form-actions"><button className="button button-secondary" type="button" onClick={() => void requestCustom()} disabled={loading || !checked}>{loading ? 'Working…' : 'Request custom niche plan'}</button>{!session ? <Link className="button button-quiet button-small" href="/account">Sign in for custom requests</Link> : null}</div>
      </section>

      {loading && !teaser ? <p className="small" role="status">Ranking demand, competition, margin, effort, IP risk, and seasonality fit…</p> : null}
      {teaser?.requiresAccount ? <section className="card"><h2>Nearest curated categories</h2><p className="small">No direct match was invented. These are metadata-only suggestions; request a custom plan for an editorial fallback.</p><div className="grid-3">{teaser.nearest?.map((card) => <article className="research-card" key={card.title}><h3>{card.title}</h3><p className="small">{card.audience}</p></article>)}</div></section> : null}
      {teaser && !teaser.requiresAccount && publicFirst ? <div className="niche-teaser-results"><NicheReportCard niche={publicFirst} onExport={() => void exportLaunchPack()} />{locked.length === 2 ? <><h2>Locked alternatives</h2><p className="small muted">Only rank, title, and audience are sent for these cards. Their products, platform picks, strategies, calculators, and planner tasks remain server-side.</p><div className="grid-2">{locked.map((niche) => <LockedNicheCard key={`${niche.rank}-${niche.title}`} niche={niche} />)}</div><section className="card unlock-card"><h2>Unlock the complete launch workspace</h2><p className="small">Reveal #2 and #3 plus margin calculator, supplier/platform review, full checkable planners, saved launch boards, comparison, and PDF export for all three.</p>{activeUnlockQuote && !activeUnlockQuote.alreadyUnlocked ? <div className="export-confirmation" role="group" aria-label="Confirm Niche Launch Report unlock">
  <strong>Confirm all 3 Launch Reports</strong>
  <p className="small">No credit has been charged yet. Review this server quote before confirming.</p>
  {activeUnlockQuote.sufficient === false ? <div className="notice notice-error" role="alert"><strong>Insufficient credits — nothing charged.</strong><p className="small">Choose <Link href="/billing">credits or an active pass</Link>, then review the quote again.</p></div> : unlockIncluded ? <p className="small"><strong>{activeUnlockQuote.authorizationType === 'free' ? 'Included with owner access — 0 credits charged.' : unlockEmailAccess ? 'Covered by owner-created email access — 0 credits charged.' : 'Covered by an active Seller Pro entitlement — 0 credits charged.'}</strong></p> : <p className="small"><strong>{unlockCharge} credit{unlockCharge === 1 ? '' : 's'} due.</strong> Current balance: {activeUnlockQuote.balance}; credits left after: {activeUnlockQuote.balanceAfter ?? 'not enough credits'}.</p>}
</div> : null}
<button type="button" className="button button-primary" disabled={unlocking || !checked} onClick={() => void unlockReports()}>{unlocking ? 'Authorizing unlock…' : activeUnlockQuote ? unlockButtonLabel : 'Review unlock — 1 credit'}</button><p className="small muted">Or use an active Seller Pro entitlement or an owner-created tool grant. Duplicate unlocks never charge again.</p>{!session ? <Link href="/account">Sign in or create an account to unlock</Link> : null}</section></> : null}</div> : null}
    </> : <><div className="grid-2 seller-research-grid">
      <section className="card"><h2>Free Seller Keyword Research</h2><p className="small">Compare your listing draft with the selected niche card’s themes and any competitor phrases you paste yourself. No scraping.</p><div className="field"><label htmlFor="seller-theme-text">Keyword / niche themes</label><textarea id="seller-theme-text" rows={3} value={keywordThemes} onChange={(event) => { setKeywordThemes(event.target.value); setAnalysis(null); }} placeholder="Prefilled from a Niche Finder card, or enter your own themes" /></div><div className="field"><label htmlFor="seller-listing-draft">Listing draft</label><textarea id="seller-listing-draft" rows={9} value={listingDraft} onChange={(event) => { setListingDraft(event.target.value); setAnalysis(null); }} placeholder="Handmade cotton tote with organic cotton, adjustable straps, and a zip pocket…" /></div><div className="field"><label htmlFor="seller-competitor-text">Competitor phrases (optional, user-pasted)</label><textarea id="seller-competitor-text" rows={5} value={competitorText} onChange={(event) => { setCompetitorText(event.target.value); setAnalysis(null); }} placeholder="Phrases you have reviewed yourself; ApplyKit will not scrape them." /></div>{error ? <div className="notice notice-error" role="alert">{error}</div> : null}{notice ? <div className="notice notice-success" role="status">{notice}</div> : null}<div className="form-actions"><button className="button button-primary" type="button" onClick={checkKeywords}>Run free keyword check</button></div>{analysis ? <div className="research-result"><div className="research-metrics"><div className="research-metric"><span>Theme coverage</span><strong>{analysis.score}%</strong></div><div className="research-metric"><span>Terms reviewed</span><strong>{analysis.themeCount}</strong></div></div><p className="small"><strong>Matched:</strong> {analysis.matchedTerms.join(', ') || 'None'}</p><p className="small"><strong>Missing:</strong> {analysis.missingTerms.join(', ') || 'None'}</p><p className="small"><strong>Repeated:</strong> {analysis.repeatedTerms.join(', ') || 'None'}</p><div className="notice"><strong>Intent / clarity check</strong><p className="small">{analysis.intent}</p></div></div> : null}</section>
      <section className="card"><h2>Full report</h2><p className="small">Run Niche Finder first to rank three curated cards. The full Launch Pack includes the planner and saved launch board.</p>{report ? <><p className="small">Your unlocked report is ready.</p><button type="button" className="button button-primary" onClick={() => selectTab('niche')}>Open Launch Workspace</button></> : <div className="notice notice-warning"><strong>Run Niche Finder first</strong><p className="small">A full report needs a curated match. Unknown keywords never receive a fabricated report.</p></div>}<div className="notice" style={{ marginTop: 16 }}><strong>Basic check remains free</strong><p className="small">The full Launch Report uses one credit per three-niche set unless Seller Pro or an owner-created tool grant covers it. No live market metrics are included.</p></div></section>
    </div><SellerKeywordStudio initialKeyword={constraints.keyword} themes={keywordThemes} onThemesChange={(value) => { setKeywordThemes(value); setAnalysis(null); }} /></>}

    {report ? <div className="unlocked-report"><div className="divider" /><div className="section-heading"><div><span className="eyebrow">UNLOCKED · SAVED TO YOUR ACCOUNT</span><h2>All 3 Launch Reports</h2></div><span className="pill">Editorial + your inputs</span></div><p className="small muted">Full #2/#3 reports and deep modules are now available. Planner tasks are persisted per account, never in the guest teaser.</p>{report.customRequest ? <div className="notice notice-primary"><strong>Custom brief:</strong> {report.customRequest}</div> : null}<div className="compare-toolbar"><strong>Compare niches</strong>{report.niches.map((niche) => <label className="checkbox-row" key={niche.id}><input type="checkbox" checked={compareIds.includes(niche.id)} onChange={(event) => setCompareIds((current) => event.target.checked ? [...current, niche.id] : current.filter((id) => id !== niche.id))} /> #{niche.rank} {niche.title}</label>)}</div>{compared.length > 1 ? <section className="card comparison-card"><h3>Compare selected niches</h3><div className="table-wrap"><table><thead><tr><th>Niche</th><th>Rank / fit</th><th>Best platform</th><th>First product</th></tr></thead><tbody>{compared.map((niche) => <tr key={niche.id}><td>{niche.title}</td><td>#{niche.rank} · {niche.fitScore}/100</td><td>{niche.platformRecommendation.primary.name}</td><td>{niche.productIdeas[0]}</td></tr>)}</tbody></table></div></section> : null}<div className="unlocked-report-list">{report.niches.map((niche) => <NicheReportCard key={niche.id} niche={niche} unlocked onOpen={() => { setSelectedNicheId(niche.id); window.setTimeout(() => document.getElementById('launch-workspace')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0); }} />)}</div><NichePlannerWorkspace key={selectedNicheId} report={report} planners={planners} selectedNicheId={selectedNicheId || report.niches[0].id} onSelect={setSelectedNicheId} onChange={changePlanner} onSave={savePlanner} onExport={exportLaunchPack} saving={saving} exporting={exporting} /></div> : null}

    {session && boards.length ? <section className="card saved-boards"><h2>Saved launch boards</h2><p className="small muted">Open a saved report to restore its account-saved planner progress.</p><div className="file-list">{boards.map((board) => <div key={board.reportKey}><span><strong>{board.title}</strong> · {board.nicheCount} niches · {new Date(board.updatedAt).toLocaleString()}</span><button type="button" className="button button-secondary button-small" onClick={() => void loadReport(board.reportKey).catch((caught) => setError(caught instanceof Error ? caught.message : 'Could not load board'))}>Open</button></div>)}</div></section> : null}
  </div>;
}
