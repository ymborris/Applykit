'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { PaidExportButton } from '@/components/paid-export-button';
import { creditCostForOutput } from '@/src/lib/monetization';
import type { DownloadAuthorization } from '@/lib/download-authorization';
import { recognizePdf } from '@/lib/ocr';
import { inspectTextPdf } from '@/lib/pdf-text-editor';
import { useSupabaseSession } from '@/lib/use-supabase-session';
import {
  createTranslatedTextPdf,
  translationChunks,
} from '@/lib/translate-pdf';

type Inspection = Awaited<ReturnType<typeof inspectTextPdf>>;
type ProviderState = { status: string; reason: string; creditCost: number | null; monthlyBudgetUsd?: number | string };

export function PdfTranslateTool() {
  const { session } = useSupabaseSession();
  const [file, setFile] = useState<File | null>(null);
  const [inspection, setInspection] = useState<Inspection | null>(null);
  const [sourcePages, setSourcePages] = useState<string[]>([]);
  const [targetLanguage, setTargetLanguage] = useState('French');
  const [preview, setPreview] = useState('');
  const [provider, setProvider] = useState<ProviderState | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (!session) { setProvider(null); return; }
    void fetch('/api/provider-units?unit=translate-pdf', { headers: { Authorization: `Bearer ${session.access_token}` } })
      .then(async (response) => {
        const body = await response.json().catch(() => ({})) as { units?: ProviderState[]; error?: string };
        if (!response.ok) throw new Error(body.error ?? 'Provider status is unavailable.');
        setProvider(body.units?.[0] ?? { status: 'locked', reason: 'No provider control record is configured.', creditCost: null });
      })
      .catch((caught) => setProvider({ status: 'locked', reason: caught instanceof Error ? caught.message : 'Provider status is unavailable.', creditCost: null }));
  }, [session]);

  async function chooseFile(selected: File | undefined) {
    setError(''); setNotice(''); setPreview(''); setInspection(null); setSourcePages([]); setFile(selected ?? null);
    if (!selected) return;
    if (selected.type !== 'application/pdf' && !selected.name.toLowerCase().endsWith('.pdf')) {
      setFile(null); setError('Choose a PDF file.'); return;
    }
    if (selected.size > 25 * 1024 * 1024) { setFile(null); setError('Choose a PDF smaller than 25 MB.'); return; }
    setBusy(true); setProgress('Inspecting selectable text…');
    try {
      const result = await inspectTextPdf(selected);
      setInspection(result);
      let pages = result.pages.map((page) => page.text);
      if (result.scannedPages > 0) {
        setProgress(`Running local OCR for ${result.scannedPages} scanned page${result.scannedPages === 1 ? '' : 's'}…`);
        const recognized = await recognizePdf(selected, (event) => setProgress(event.status));
        pages = pages.map((text, index) => text.trim() ? text : recognized.pages[index]?.text ?? '');
      }
      if (!pages.some((page) => page.trim())) throw new Error('No selectable or OCR-readable text was found. Try a clearer PDF.');
      setSourcePages(pages);
      setNotice('Source text is ready for review. No translation or charge has occurred.');
    } catch (caught) {
      setFile(null); setInspection(null); setSourcePages([]);
      setError(caught instanceof Error ? caught.message : 'The PDF could not be inspected.');
    } finally { setBusy(false); setProgress(''); }
  }

  async function previewFirstPage() {
    setError(''); setNotice(''); setPreview('');
    if (!session) { setError('Sign in or create a free account to use the page-one preview.'); return; }
    if (!sourcePages[0]) { setError('Choose a PDF first.'); return; }
    setBusy(true);
    try {
      const response = await fetch('/api/pdf/translate/preview', {
        method: 'POST',
        headers: { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ page: 1 }),
      });
      const body = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(body.error ?? 'The preview rate limit could not be checked.');
      setPreview(sourcePages[0]);
      setNotice('Free page-one source-text preview. This is not a translation.');
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'The page-one preview could not be created.'); }
    finally { setBusy(false); }
  }

  async function translateOutput(authorization: DownloadAuthorization) {
    if (!session || !sourcePages.length) throw new Error('Sign in and choose a PDF first.');
    const translated: string[] = new Array(sourcePages.length);
    for (const chunk of translationChunks(sourcePages)) {
      const response = await fetch('/api/pdf/translate', {
        method: 'POST',
        headers: { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          downloadId: authorization.downloadId,
          inputCount: sourcePages.length,
          startPage: chunk.startPage,
          pages: chunk.pages,
          targetLanguage,
        }),
      });
      const body = await response.json().catch(() => ({})) as { pages?: string[]; error?: string };
      if (!response.ok) throw new Error(body.error ?? 'The translation provider could not complete this batch.');
      if (!Array.isArray(body.pages) || body.pages.length !== chunk.pages.length) throw new Error('The provider returned an incomplete page batch.');
      chunk.pages.forEach((_, index) => { translated[chunk.startPage - 1 + index] = body.pages![index]; });
    }
    if (translated.some((page) => typeof page !== 'string')) throw new Error('The provider did not return every page.');
    const blob = await createTranslatedTextPdf(translated);
    return { blob, filename: 'applykit-translated.pdf' };
  }

  const active = provider?.status === 'active';
  const estimatedCredits = sourcePages.length ? creditCostForOutput('translate-pdf', { pageCount: sourcePages.length }) : 0;

  return <div>
    <div className="notice notice-warning"><strong>Translate is locked until its cost/layout spike passes</strong><p className="small">Full-file translation requires an approved measured-cost spike, a positive monthly provider budget, and a reserved paid export. It costs at least 2 credits per 10-page block. Scanned OCR is included in that same unit.</p></div>
    <section className="card" style={{ marginTop: 18 }}>
      <h2>Choose and review a PDF</h2>
      <p className="small muted">Text is extracted locally. Scanned pages use ApplyKit’s local English OCR. Source text is sent to the configured translation provider only after paid authorization; it is not stored in Supabase.</p>
      <label className="upload-zone"><strong>{file ? file.name : 'Choose a PDF to translate'}</strong><span>Local inspection and OCR · up to 25 MB</span><input type="file" accept="application/pdf,.pdf" onChange={(event) => { void chooseFile(event.target.files?.[0]); }} /></label>
      {busy ? <div className="notice" style={{ marginTop: 16 }}>{progress || 'Reading PDF…'}</div> : null}
      {error ? <div className="notice notice-error" role="alert" style={{ marginTop: 16 }}>{error}</div> : null}
      {notice ? <div className="notice notice-success" role="status" style={{ marginTop: 16 }}>{notice}</div> : null}
      {sourcePages.length ? <div style={{ marginTop: 20 }}>
        <div className="form-actions"><button className="button button-secondary" type="button" onClick={() => { void previewFirstPage(); }} disabled={busy || !session}>Free page-one source preview</button><span className="small muted">{sourcePages.length} page{sourcePages.length === 1 ? '' : 's'} · {inspection?.scannedPages ?? 0} scanned page{inspection?.scannedPages === 1 ? '' : 's'} detected</span></div>
        {!session ? <p className="small" style={{ marginTop: 16 }}><Link href="/account">Sign in or create an account</Link> for the account-gated preview and paid export.</p> : null}
        {preview ? <div className="field" style={{ marginTop: 16 }}><label htmlFor="translate-page-preview">Page 1 source text</label><textarea id="translate-page-preview" rows={10} value={preview} readOnly /></div> : null}
        <details style={{ marginTop: 16 }}><summary>Review or edit source text before translation</summary><div style={{ maxHeight: 360, overflow: 'auto', marginTop: 12 }}>{sourcePages.map((text, index) => <div className="field" key={index} style={{ marginBottom: 12 }}><label htmlFor={`translate-source-${index + 1}`}>Page {index + 1}</label><textarea id={`translate-source-${index + 1}`} rows={5} value={text} onChange={(event) => setSourcePages((current) => current.map((page, pageIndex) => pageIndex === index ? event.target.value : page))} /></div>)}</div></details>
      </div> : null}
      <div className="divider" />
      <h3>Full translated PDF</h3>
      <div className="field" style={{ marginTop: 12, maxWidth: 360 }}><label htmlFor="translate-language">Target language</label><input id="translate-language" value={targetLanguage} onChange={(event) => setTargetLanguage(event.target.value)} placeholder="French, Spanish, English…" /></div>
      {provider && !active ? <div className="notice notice-warning" style={{ marginTop: 16 }}><strong>{provider.status === 'inactive' ? 'Provider unit inactive' : 'Provider unit locked'}</strong><p className="small">{provider.reason}</p></div> : null}
      {active ? <div style={{ marginTop: 16 }}><PaidExportButton
        tool="translate-pdf"
        pageCount={sourcePages.length}
        confirmBeforeCharge
        revision={JSON.stringify([file?.name, file?.size, targetLanguage, sourcePages, provider?.creditCost])}
        label={`Translate PDF — ${estimatedCredits} credit${estimatedCredits === 1 ? '' : 's'} for ${sourcePages.length} page${sourcePages.length === 1 ? '' : 's'}`}
        busyLabel="Translating and authorizing PDF…"
        documentName="translated PDF"
        getOutput={translateOutput}
      /></div> : <button className="button button-secondary" type="button" disabled style={{ marginTop: 16 }}>Full Translate unavailable</button>}
      <p className="small muted" style={{ marginTop: 16 }}>Layout is best-effort. Verify names, numbers, dates, URLs, and images. Original complex graphics are not guaranteed to be preserved.</p>
    </section>
  </div>;
}
