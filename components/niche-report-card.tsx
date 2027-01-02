'use client';

import Link from 'next/link';
import type { EvidenceBadge, LockedNicheMetadata, NicheReport, PublicNiche } from '@/lib/niche-types';
import { nicheInterestVisible } from '@/lib/niche-interest';

function Badge({ badge }: { badge: EvidenceBadge }) {
  return <span className="pill evidence-badge">{badge}</span>;
}

function ReportLink({ href, children, className = '' }: { href: string; children: React.ReactNode; className?: string }) {
  if (href.startsWith('http')) return <a className={className} href={href} target="_blank" rel="noreferrer">{children} ↗</a>;
  return <Link className={className} href={href}>{children}</Link>;
}

function points(value: number) {
  return Number.isInteger(value) ? String(value) : value.toFixed(2);
}

/**
 * Shared presentation for the public #1 and authenticated full reports. This
 * module contains no curated catalog or locked niche body; data is passed only
 * after the corresponding server response authorizes it.
 */
export function NicheReportCard({ niche, unlocked = false, onOpen, onExport }: {
  niche: NicheReport | PublicNiche;
  unlocked?: boolean;
  onOpen?: () => void;
  onExport?: () => void;
}) {
  const full = 'plannerTemplate' in niche;
  // First-party interest panel renders only at the n≥20 privacy threshold
  // with a dated count; below it the panel is hidden entirely (never a dead
  // "Not connected" placeholder, never invented demand data).
  const interestVisible = nicheInterestVisible(niche.interest);
  const firstProduct = niche.productIdeas[0] ?? niche.title;
  const themes = `${niche.title} ${niche.productIdeas.join(' ')}`;
  const mockupHref = `/seller/studio?tab=mockup&idea=${encodeURIComponent(firstProduct)}`;
  const keywordHref = `/seller/studio?tab=keywords&keyword=${encodeURIComponent(niche.title)}&themes=${encodeURIComponent(themes)}`;
  return <article className={`card niche-report-card ${unlocked ? 'unlocked-niche-report' : ''}`} data-niche-rank={niche.rank}>
    <div className="section-heading"><div><span className="eyebrow">RANK #{niche.rank} · {niche.matchType.replace('-', ' ')}</span><h2>{niche.title}</h2></div><Badge badge={niche.badge} /></div>
    <p><strong>Target audience:</strong> {niche.audience}</p><p><strong>Problem:</strong> {niche.problem}</p>
    <div className="research-metrics"><div className="research-metric"><span>Transparent fit score</span><strong>{niche.fitScore}/100</strong></div>{interestVisible ? <div className="research-metric"><span>ApplyKit user interest</span><strong>{niche.interest.value} real events</strong><small className="muted">n={niche.interest.sampleSize} · {niche.interest.searches} searches · {niche.interest.saves} saves · {niche.interest.unlocks} unlocks · counted {niche.interest.countedAt}</small></div> : null}</div>
    <div className="evidence-legend"><Badge badge="Verified" /><span>source + date</span><Badge badge="Editorial" /><span>curated judgment</span><Badge badge="AI estimate" /><span>not used here</span><Badge badge="ApplyKit user interest" /><span>first-party only</span></div>
    <h3>Fit-score breakdown</h3>
    <ul className="fit-breakdown">{niche.fitBreakdown.map((factor) => <li key={factor.id}><strong>{factor.label}:</strong> {factor.score}/100 × {factor.weight}% = {points(factor.points)} points <Badge badge={factor.badge} /><span> — {factor.explanation}</span></li>)}</ul>
    <h3>Concrete product ideas</h3><ul>{niche.productIdeas.map((idea) => <li key={idea}>{idea}</li>)}</ul>
    <div className="notice notice-primary"><strong>Best platform recommendation</strong><p><strong>Primary: {niche.platformRecommendation.primary.name}</strong> — {niche.platformRecommendation.primary.reason} <ReportLink href={niche.platformRecommendation.primary.url}>Review platform</ReportLink></p><p><strong>Backup: {niche.platformRecommendation.backup.name}</strong> — {niche.platformRecommendation.backup.reason} <ReportLink href={niche.platformRecommendation.backup.url}>Compare backup</ReportLink></p><Badge badge={niche.platformRecommendation.badge} /></div>
    <section><h3>Selling strategy / launch plan</h3><p><strong>Positioning:</strong> {niche.sellingPlan.positioning}</p><p><strong>Offer:</strong> {niche.sellingPlan.offer}</p><p><strong>First products to list:</strong> {niche.sellingPlan.firstProducts.join(' · ')}</p><p><strong>Price / margin summary:</strong> {niche.sellingPlan.priceMarginSummary} <Badge badge="Editorial" /></p><h4>Platform setup steps</h4><ol>{niche.sellingPlan.setupSteps.map((step) => <li key={step}>{step}</li>)}</ol><h4>Organic traffic / content plan</h4><ul>{niche.sellingPlan.organicPlan.map((step) => <li key={step}>{step}</li>)}</ul></section>
    <section><h3>Free 7-day validation sprint outline</h3><p className="small muted">{unlocked ? 'The checkable tasks, notes, and saved progress are in the launch workspace below.' : 'Free preview: the #1 outline is included. Locked #2/#3 planner tasks stay redacted until unlock.'}</p><ol className="planner-outline-list">{niche.plannerOutline.daily.map((day) => <li key={day.day}><strong>Day {day.day} — {day.label}.</strong> {day.description} <ReportLink className="small report-tool-link" href={day.toolHref}>{day.toolLabel}</ReportLink></li>)}</ol><div className="weekly-outline">{niche.plannerOutline.weekly.map((week) => <section key={week.week}><h4>{week.label}</h4><p className="small">{week.rhythm}</p></section>)}</div></section>
    <section><h3>Risks / IP flags</h3><ul>{niche.risks.map((risk) => <li key={risk}>{risk} <Badge badge="Editorial" /></li>)}</ul></section>
    {full ? <section><h3>Platform / supplier review</h3><p className="small muted">Dates are editorial record dates, not live verification. Re-check official terms and obtain real supplier quotes.</p><ul className="file-list">{niche.platformComparison.map((platform) => <li key={platform.name}><span>{platform.name}</span><span>{platform.lastCheckedDate} · {platform.reason}</span></li>)}</ul><ul className="file-list">{niche.supplierComparison.map((supplier) => <li key={supplier.name}><span>{supplier.name}</span><span>{supplier.lastCheckedDate || 'Not checked'} · {supplier.note}</span></li>)}</ul></section> : null}
    <section><h3>Dated evidence links</h3><ul>{niche.evidenceLinks.map((link) => <li key={link.url}><Badge badge={link.badge} /> <strong>{link.label}</strong> · {link.date} · <a href={link.url} target="_blank" rel="noreferrer">{link.url} ↗</a><p className="small muted">{link.note}</p></li>)}</ul>{interestVisible ? <p className="small"><Badge badge="ApplyKit user interest" /> {niche.interest.note}</p> : null}</section>
    <div className="form-actions"><Link className="button button-primary button-small" href={mockupHref}>Create mockups</Link><Link className="button button-secondary button-small" href={keywordHref}>Seller Keyword Research</Link>{onOpen ? <button type="button" className="button button-secondary button-small" onClick={onOpen}>Open planner & modules</button> : null}{onExport ? <button type="button" className="button button-secondary button-small" onClick={onExport}>Export Launch Pack PDF</button> : null}</div>
  </article>;
}

/** The entire locked wire card is rank, title, and one-line audience. */
export function LockedNicheCard({ niche }: { niche: LockedNicheMetadata }) {
  return <article className="card locked-niche-card" data-locked-rank={niche.rank}><h3>#{niche.rank} {niche.title}</h3><p className="small">{niche.audience}</p></article>;
}
