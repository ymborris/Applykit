'use client';

import { useState } from 'react';
import { AiGenerateButton } from '@/components/ai-generation';
import { OutputFormatPicker } from '@/components/output-format-picker';
import { StudentsUploadPanel } from '@/components/students-upload';
import { countWords } from '@/lib/ai-shared';

function aiRevision(unit: string, text: string, topic?: string) {
  return JSON.stringify([unit, text, topic ?? '']);
}

/**
 * Optional paid Seller Studio AI assists: keyword clusters/intent, listing
 * improvement, and review-insight themes. Every output is generated from the
 * seller's own pasted material; the prompt hard-forbids invented search
 * volumes, sales figures, or any metric, and the free deterministic versions
 * stay available in their existing tabs.
 */
export function SellerAiTools() {
  return <div>
    <div className="notice notice-primary"><strong>Seller AI assists (optional)</strong><p className="small">Each assist costs 1 credit or is included with Seller Pro / General Pass, runs on your own pasted drafts, and never produces search volumes, sales estimates, or other invented metrics. The free deterministic tools remain in their tabs.</p></div>
    <KeywordAssistantTool />
    <ListingImproverTool />
    <ReviewInsightsAiTool />
  </div>;
}

function KeywordAssistantTool() {
  const [niche, setNiche] = useState('');
  const [draft, setDraft] = useState('');
  const [output, setOutput] = useState('');
  const [fallbackNotice, setFallbackNotice] = useState('');
  return <section className="card">
    <span className="eyebrow">AI · 1 CREDIT OR SELLER PRO / GENERAL PASS</span><h2>Keyword research assistant</h2>
    <p className="small muted">Clusters and buyer-intent notes built from your niche and drafts. No search volumes or sales figures are ever shown, because none are measured here — these are word suggestions, not demand data.</p>
    <Field id="seller-ai-niche" label="Product or niche" value={niche} onChange={(value) => { setNiche(value); setOutput(''); }} />
    <StudentsUploadPanel onText={(value) => { setDraft(value.slice(0, 30000)); setOutput(''); }} label="Upload your draft keywords or listing notes" hint="PDF, DOCX, TXT, MD, or image · read locally" />
    <Field id="seller-ai-draft" label="Draft keywords / material" value={draft} onChange={(value) => { setDraft(value); setOutput(''); }} rows={8} />
    {fallbackNotice ? <div className="notice notice-success" role="status">{fallbackNotice}</div> : null}
    <div className="form-actions">
      <AiGenerateButton unit="seller-keyword-ai" tool="seller-keyword-ai" text={draft} topic={niche} revision={aiRevision('seller-keyword-ai', draft, niche)} documentName="keyword research assist"
        label="Suggest keyword clusters — 1 credit"
        onResult={(value) => { setOutput(value); setFallbackNotice(''); }}
        onBudgetFallback={() => {
          setOutput('AI budget used up — free deterministic keyword breakdown instead:\n\n' + deterministicKeywordBreakdown(draft));
          setFallbackNotice('The monthly AI budget was used up, so the free deterministic breakdown ran instead. Nothing was charged.');
        }} />
    </div>
    {output ? <AiOutput slug="seller-keyword-ai" title="Keyword research assist" output={output} footer="Keyword ideas from your own material — no measured demand data." /> : null}
  </section>;
}

function ListingImproverTool() {
  const [draft, setDraft] = useState('');
  const [output, setOutput] = useState('');
  const [fallbackNotice, setFallbackNotice] = useState('');
  return <section className="card">
    <span className="eyebrow">AI · 1 CREDIT OR SELLER PRO / GENERAL PASS</span><h2>Listing improver</h2>
    <p className="small muted">Title options, tags, and a description rewritten from your pasted draft. Every factual claim comes from your draft; nothing is added, and no metrics are invented.</p>
    <StudentsUploadPanel onText={(value) => { setDraft(value.slice(0, 30000)); setOutput(''); }} label="Upload your listing draft" hint="PDF, DOCX, TXT, MD, or image · read locally" />
    <Field id="listing-improver-draft" label="Listing draft (title, tags, description)" value={draft} onChange={(value) => { setDraft(value); setOutput(''); }} rows={8} />
    {fallbackNotice ? <div className="notice notice-success" role="status">{fallbackNotice}</div> : null}
    <div className="form-actions">
      <AiGenerateButton unit="listing-improver" tool="listing-improver" text={draft} revision={aiRevision('listing-improver', draft)} documentName="listing improvement"
        label="Improve listing with AI — 1 credit"
        onResult={(value) => { setOutput(value); setFallbackNotice(''); }}
        onBudgetFallback={() => {
          const audit = deterministicListingAudit(draft);
          setOutput(`AI budget used up — free deterministic audit instead:\n\n${audit}`);
          setFallbackNotice('The monthly AI budget was used up, so the free deterministic audit ran instead. Nothing was charged.');
        }} />
    </div>
    {output ? <AiOutput slug="listing-improver" title="Listing improvement" output={output} footer="AI-drafted listing text — verify every claim against your real product." /> : null}
  </section>;
}

function ReviewInsightsAiTool() {
  const [reviews, setReviews] = useState('');
  const [output, setOutput] = useState('');
  const [fallbackNotice, setFallbackNotice] = useState('');
  return <section className="card">
    <span className="eyebrow">AI · 1 CREDIT OR SELLER PRO / GENERAL PASS</span><h2>Review insights AI summary</h2>
    <p className="small muted">Themes, praise, complaints, and suggestions from reviews you have permission to use. Counts reflect only what the reviews say. The free phrase counter stays in the Review insights tab.</p>
    <StudentsUploadPanel onText={(value) => { setReviews(value.slice(0, 30000)); setOutput(''); }} label="Upload your reviews" hint="PDF, DOCX, TXT, MD, or image · read locally" />
    <Field id="review-ai-reviews" label="Reviews (one per paragraph)" value={reviews} onChange={(value) => { setReviews(value); setOutput(''); }} rows={8} />
    {fallbackNotice ? <div className="notice notice-success" role="status">{fallbackNotice}</div> : null}
    <div className="form-actions">
      <AiGenerateButton unit="review-insights-ai" tool="review-insights-ai" text={reviews} revision={aiRevision('review-insights-ai', reviews)} documentName="review insights summary"
        label="Summarize review themes — 1 credit"
        onResult={(value) => { setOutput(value); setFallbackNotice(''); }}
        onBudgetFallback={() => {
          setOutput(`AI budget used up — free deterministic phrase counts instead:\n\n${deterministicReviewCounts(reviews)}`);
          setFallbackNotice('The monthly AI budget was used up, so the free deterministic counts ran instead. Nothing was charged.');
        }} />
    </div>
    {output ? <AiOutput slug="review-insights-ai" title="Review insights summary" output={output} footer="AI theme summary — re-read the reviews before acting on it." /> : null}
  </section>;
}

function AiOutput({ slug, title, output, footer }: { slug: string; title: string; output: string; footer: string }) {
  return <div className="research-result">
    <div className="notice notice-primary"><strong>AI output — review before publishing.</strong><p className="small">Generated from your own material. Verify every claim against your real product and the marketplace rules.</p></div>
    <div className="document-preview" style={{ whiteSpace: 'pre-wrap' }}>{output}</div>
    <OutputFormatPicker document={{ slug, title, paragraphs: output.split(/\n\n+/), footer }} />
  </div>;
}

function Field({ id, label, value, onChange, rows }: { id: string; label: string; value: string; onChange: (value: string) => void; rows?: number }) {
  return rows ? <div className="field"><label htmlFor={id}>{label}</label><textarea id={id} rows={rows} value={value} onChange={(event) => onChange(event.target.value)} /></div>
    : <div className="field"><label htmlFor={id}>{label}</label><input id={id} value={value} onChange={(event) => onChange(event.target.value)} /></div>;
}

/* Deterministic fallbacks mirroring the free seller tools, inline to keep the AI tab self-contained. */
function deterministicKeywordBreakdown(draft: string): string {
  const words = draft.toLowerCase().match(/[a-z][a-z'-]{2,}/g) ?? [];
  const counts = new Map<string, number>();
  for (const word of words) counts.set(word, (counts.get(word) ?? 0) + 1);
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);
  return [
    'Frequent words in your draft (your own material only, no demand data):',
    ...top.map(([word, count]) => `- ${word}: ${count} mention${count === 1 ? '' : 's'}`),
  ].join('\n');
}

function deterministicListingAudit(draft: string): string {
  const words = countWords(draft);
  const titleLine = draft.split('\n').map((line) => line.trim()).find(Boolean) ?? '';
  return [
    `- Draft length: ${words} words (marketplace descriptions are typically 150-300 words).`,
    `- First line (acts as your title draft): ${titleLine.slice(0, 120) || '(empty)'}`,
    '- Review that every claim matches your real product; add measurements, materials, and shipping facts yourself.',
  ].join('\n');
}

function deterministicReviewCounts(reviews: string): string {
  const paragraphs = reviews.split(/\n\s*\n/).map((part) => part.trim()).filter(Boolean);
  const words = reviews.toLowerCase().match(/[a-z][a-z'-]{2,}/g) ?? [];
  const counts = new Map<string, number>();
  for (const word of words) counts.set(word, (counts.get(word) ?? 0) + 1);
  const top = [...counts.entries()].filter(([word]) => !['the', 'and', 'for', 'with', 'this', 'that', 'have', 'was', 'are', 'you', 'but', 'not', 'from'].includes(word)).sort((a, b) => b[1] - a[1]).slice(0, 8);
  return [
    `${paragraphs.length} review paragraph(s). Most frequent words (deterministic counts):`,
    ...top.map(([word, count]) => `- ${word}: ${count}`),
  ].join('\n');
}
