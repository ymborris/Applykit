'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { downloadBlob, formatBytes } from '@/lib/image';
import {
  combineOcrPages,
  recognizeImage,
  recognizePdf,
  type OcrProgress,
  type OcrResult,
} from '@/lib/ocr';
import { inspectPdfScans } from '@/lib/pdf-processor';
import { ocrResultToDocx, ocrResultToReviewedDocx } from '@/lib/ocr-export';
import {
  analyzeVisualFile,
  type VisualPageAnalysis,
} from '@/lib/visual-migration';
import { creditCostForOutput } from '@/src/lib/monetization';
import { VisualRegionPreviews } from '@/components/visual-region-previews';
import type { VisualRegion } from '@/lib/ocr-layout';
import { useSupabaseSession } from '@/lib/use-supabase-session';
import {
  authorizeDownload,
  completeDownload,
  DownloadAuthorizationError,
  quoteDownload,
  releaseDownload,
  type DownloadAuthorization,
  type DownloadQuote,
} from '@/lib/download-authorization';

function isPdf(file: File) {
  return file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
}

function outputName(file: File, extension: string) {
  const base = file.name.replace(/\.[^.]+$/, '') || 'document';
  return `${base}-${extension}`;
}

type PendingDocx = {
  blob: Blob;
  name: string;
  idempotencyKey: string;
  authorization?: DownloadAuthorization;
  quote?: DownloadQuote;
  downloadStarted: boolean;
  reviewed: boolean;
};

function newPendingDocx(blob: Blob, name: string, reviewed = false): PendingDocx {
  return { blob, name, idempotencyKey: crypto.randomUUID(), downloadStarted: false, reviewed };
}

export function PdfOcrTool() {
  const { session } = useSupabaseSession();
  const exportLock = useRef(false);
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<OcrResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [docxBusy, setDocxBusy] = useState(false);
  const [editBusy, setEditBusy] = useState(false);
  const [visualBusy, setVisualBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [scanMessage, setScanMessage] = useState('');
  const [progress, setProgress] = useState<OcrProgress | null>(null);
  const [analyses, setAnalyses] = useState<VisualPageAnalysis[]>([]);
  const [regions, setRegions] = useState<VisualRegion[]>([]);
  const [pendingDocx, setPendingDocx] = useState<PendingDocx | null>(null);
  const [visualReviewApproved, setVisualReviewApproved] = useState(false);

  useEffect(() => {
    let active = true;
    setScanMessage('');
    if (!file || !isPdf(file)) return () => { active = false; };
    inspectPdfScans(file).then((inspection) => {
      if (!active) return;
      setScanMessage(inspection.scannedPages > 0
        ? `Scan heuristic: ${inspection.scannedPages} of ${inspection.pageCount} pages have little or no selectable text. OCR is recommended for those pages; hidden OCR text can still require review.`
        : `No image-only pages were detected by the selectable-text heuristic. You can still run OCR if the text is unclear.`);
    }).catch(() => {
      if (active) setScanMessage('Automatic scan inspection is unavailable for this PDF. You can still try local OCR.');
    });
    return () => { active = false; };
  }, [file]);

  function chooseFile(selected: File | undefined) {
    if (editBusy) {
      setError('Wait for the current export reservation to be released before choosing another file.');
      return;
    }
    if (pendingDocx?.authorization) {
      setError(pendingDocx.downloadStarted
        ? 'Finish or reconcile the current paid export before choosing another file.'
        : 'Release the unused export reservation by editing the text or retrying export before choosing another file.');
      return;
    }
    setError(''); setNotice(''); setResult(null); setProgress(null);
    setAnalyses([]); setRegions([]); setPendingDocx(null); setVisualReviewApproved(false);
    if (!selected) { setFile(null); return; }
    const pdf = isPdf(selected);
    if (!pdf && !selected.type.startsWith('image/')) {
      setFile(null); setError('Choose a PDF or an image file.'); return;
    }
    if (selected.size > 25 * 1024 * 1024) {
      setFile(null); setError('Choose a file smaller than 25 MB for browser OCR.'); return;
    }
    setFile(selected);
  }

  async function process() {
    if (!file) return;
    if (editBusy) {
      setError('Wait for the current export reservation to be released before running OCR again.');
      return;
    }
    if (pendingDocx?.authorization) {
      setError(pendingDocx.downloadStarted
        ? 'Finish or reconcile the current paid export before running OCR again.'
        : 'Release the unused export reservation by editing the text or retrying export before running OCR again.');
      return;
    }
    setBusy(true); setError(''); setNotice(''); setResult(null); setPendingDocx(null);
    setAnalyses([]); setRegions([]); setVisualReviewApproved(false);
    setProgress({ status: 'Preparing local OCR engine', progress: 0 });
    try {
      const recognized = isPdf(file)
        ? await recognizePdf(file, setProgress)
        : await recognizeImage(file, setProgress);
      setResult(recognized);
      if (!recognized.pages.some((page) => page.text.trim())) {
        setError('No text was recognized. Try a sharper, larger image or a PDF with clearer scan quality.');
      } else {
        setNotice('OCR complete. Review and edit each page before exporting.');
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'OCR could not process this file. Check that it is readable and not encrypted.');
    } finally {
      setBusy(false);
    }
  }

  async function updatePageText(pageNumber: number, text: string) {
    if (editBusy) return;
    if (pendingDocx?.downloadStarted) {
      setError('The export download has started. Retry its completion before editing this proofread text.');
      return;
    }
    if (pendingDocx?.authorization) {
      if (!session) {
        setError('Sign in again to release the unused export reservation before editing.');
        return;
      }
      setEditBusy(true);
      try {
        try {
          await releaseDownload(session.access_token, pendingDocx.authorization.downloadId);
        } catch {
          setError('The unused export reservation could not be released. Retry before editing to avoid an orphaned credit.');
          return;
        }
      } finally {
        setEditBusy(false);
      }
    }
    setPendingDocx(null); setVisualReviewApproved(false);
    setResult((current) => {
      if (!current) return current;
      const pages = current.pages.map((page) => page.pageNumber === pageNumber ? { ...page, text } : page);
      return { ...current, ...combineOcrPages(pages) };
    });
  }

  function saveText() {
    if (!result || !file) return;
    downloadBlob(new Blob([result.text], { type: 'text/plain;charset=utf-8' }), outputName(file, 'ocr.txt'));
  }

  async function exportDocxInternal(includeVisuals = false) {
    if (!result || !file) return;
    setError(''); setNotice('');
    let pending = pendingDocx;
    if (!pending) {
      setDocxBusy(true);
      try {
        // Generate locally first. A failed OCR/DOCX operation never reserves a
        // credit or creates a paid download record.
        const blob = includeVisuals
          ? await ocrResultToReviewedDocx(result, analyses, regions, { reviewed: visualReviewApproved })
          : await ocrResultToDocx(result);
        pending = newPendingDocx(blob, outputName(file, includeVisuals ? 'reviewed.docx' : 'proofread.docx'), includeVisuals);
        setPendingDocx(pending);
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : 'The DOCX could not be created.');
        setDocxBusy(false);
        return;
      } finally {
        setDocxBusy(false);
      }
    }
    if (!pending) return;
    if (pending.reviewed !== includeVisuals) {
      setError('Finish or release the current DOCX export before starting a different export type.');
      return;
    }
    if (!session) {
      setError('Sign in to authorize the paid DOCX export. Your local OCR and proofreading remain available without an account.');
      return;
    }

    if (!pending.authorization && !pending.quote) {
      // The first click is a read-only quote. The local DOCX may be prepared for
      // review, but no reservation, credit, or download occurs until the next
      // click explicitly confirms the displayed charge or coverage.
      setDocxBusy(true);
      try {
        const quote = await quoteDownload(session.access_token, {
          tool: 'pdf-ocr-docx',
          pageCount: result.pages.length,
        });
        const current = { ...pending, quote };
        setPendingDocx(current);
        setNotice(quote.authorizationType === 'entitlement' || quote.authorizationType === 'free'
          ? 'Review the included access below. No credit has been charged.'
          : `Review the ${quote.chargeCreditCost ?? quote.creditCost}-credit charge below. No credit has been charged.`);
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : 'The DOCX quote could not be completed.');
      } finally {
        setDocxBusy(false);
      }
      return;
    }
    if (pending.quote && !pending.quote.sufficient) {
      setError('This export needs credits or an active in-scope pass. Nothing was charged; your proofread text remains available.');
      return;
    }

    setDocxBusy(true);
    let current = pending;
    let released = false;
    try {
      if (!current.authorization) {
        const authorization = await authorizeDownload(session.access_token, {
          tool: 'pdf-ocr-docx',
          idempotencyKey: current.idempotencyKey,
          // recognizePdf recognizes every source page; never substitute a
          // silent one-page default for a multi-page document.
          pageCount: result.pages.length,
        });
        current = { ...current, authorization, quote: undefined };
        setPendingDocx(current);
      }
      const authorization = current.authorization;
      if (!authorization) throw new Error('The download authorization is missing.');
      if (!current.downloadStarted) {
        downloadBlob(current.blob, current.name);
        current = { ...current, downloadStarted: true };
        setPendingDocx(current);
      }
      // If the previous response was lost after download, this call is retried
      // without downloading or reserving another credit. The RPC is idempotent.
      await completeDownload(session.access_token, authorization.downloadId);
      setPendingDocx(null);
      setNotice('Proofread DOCX downloaded. The export authorization was recorded without storing document content.');
    } catch (caught) {
      if (current.authorization && !current.downloadStarted) {
        try {
          await releaseDownload(session.access_token, current.authorization.downloadId);
          released = true;
        } catch { /* retain the reservation for a safe retry/reconciliation */ }
      }
      setPendingDocx(released ? newPendingDocx(current.blob, current.name, current.reviewed) : current);
      if (caught instanceof DownloadAuthorizationError && caught.status === 402) {
        if (!current.authorization) {
          current = { ...current, quote: undefined };
          setPendingDocx(current);
        }
        const credits = result ? creditCostForOutput('pdf-ocr-docx', { pageCount: result.pages.length }) : 0;
        setError(`This export needs ${credits} credit${credits === 1 ? '' : 's'} or an active in-scope pass. Your proofread text is still available to download for free.`);
      } else if (current.downloadStarted) {
        setError('The download was started, but completion could not be confirmed. Retry the same export to confirm it without charging again.');
      } else {
        setError(caught instanceof Error ? caught.message : 'The paid DOCX export could not be authorized.');
      }
    } finally {
      setDocxBusy(false);
    }
  }

  async function exportDocx(includeVisuals = false) {
    if (exportLock.current) return;
    exportLock.current = true;
    try {
      await exportDocxInternal(includeVisuals);
    } finally {
      exportLock.current = false;
    }
  }

  async function detectVisualRegions() {
    if (!file) return;
    setVisualBusy(true); setError(''); setNotice('');
    try {
      const next = await analyzeVisualFile(file, { pdf: isPdf(file) });
      setAnalyses(next);
      setRegions(next.flatMap((page) => page.regions));
      setVisualReviewApproved(false);
      setNotice(`Found ${next.reduce((total, page) => total + page.regions.length, 0)} visual candidates. Review them before exporting any crop.`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Visual analysis could not be completed.');
    } finally {
      setVisualBusy(false);
    }
  }

  function toggleRegion(id: string) {
    setVisualReviewApproved(false);
    setRegions((current) => current.map((region) => region.id === id ? { ...region, included: !region.included } : region));
  }

  const hasText = result?.pages.some((page) => page.text.trim()) ?? false;
  const includedRegions = regions.filter((region) => region.included && !region.duplicateOf).length;
  const ocrPageCount = result?.pages.length ?? 0;
  const ocrCreditCost = ocrPageCount > 0
    ? creditCostForOutput('pdf-ocr-docx', { pageCount: ocrPageCount })
    : 0;
  const docxActionLabel = pendingDocx?.downloadStarted
    ? `Confirm ${pendingDocx.reviewed ? 'reviewed ' : ''}DOCX download`
    : pendingDocx?.authorization
      ? `Retry paid ${pendingDocx.reviewed ? 'reviewed ' : ''}DOCX export`
      : pendingDocx?.quote
        ? pendingDocx.quote.authorizationType === 'entitlement' || pendingDocx.quote.authorizationType === 'free'
          ? `Confirm ${pendingDocx.reviewed ? 'reviewed ' : ''}DOCX — included access`
          : `Confirm ${pendingDocx.reviewed ? 'reviewed ' : ''}DOCX — ${pendingDocx.quote.chargeCreditCost ?? pendingDocx.quote.creditCost} credit${(pendingDocx.quote.chargeCreditCost ?? pendingDocx.quote.creditCost) === 1 ? '' : 's'}`
        : editBusy
          ? 'Releasing reservation…'
          : `Create DOCX — ${ocrCreditCost} credit${ocrCreditCost === 1 ? '' : 's'} or active pass (${ocrPageCount} page${ocrPageCount === 1 ? '' : 's'})`;

  return (
    <div>
      <div className="tool-tabs">
        <Link className="active" href="/pdf/ocr">OCR</Link>
        <Link href="/pdf/text">Text</Link><Link href="/pdf/word">Word</Link><Link href="/pdf/images">Images</Link>
        <Link href="/pdf/merge">Merge</Link><Link href="/pdf/split">Split</Link><Link href="/pdf/compress">Rewrite</Link><Link href="/pdf/rotate">Rotate</Link><Link href="/pdf/organize">Rearrange / reorder</Link><Link href="/pdf/watermark">Watermark</Link><Link href="/pdf/page-numbers">Page numbers</Link><Link href="/pdf/redact">Redact</Link><Link href="/pdf/protect">Protect</Link><Link href="/pdf/sign">Sign</Link>
      </div>
      <div className="grid-2">
        <section className="card">
          <h2>Recognize scanned text</h2>
          <p className="small">Choose a scanned PDF or an image. OCR runs in this browser with the local English model; your source file is not uploaded for processing.</p>
          <label className="upload-zone">
            <strong>{file ? file.name : 'Choose a PDF or image'}</strong>
            <span>PDF, JPG, PNG, WebP, or another browser-supported image; up to 25 MB</span>
            <input type="file" accept="application/pdf,image/*,.pdf" onChange={(event) => chooseFile(event.target.files?.[0])} />
          </label>
          {file ? <p className="small muted">{formatBytes(file.size)} · {isPdf(file) ? 'PDF' : 'Image'}</p> : null}
          {scanMessage ? <div className="notice" role="status">{scanMessage}</div> : null}
          <div className="notice" style={{ marginTop: 16 }}><strong>English OCR + proofreading</strong><p className="small">The first run loads ApplyKit’s pinned worker, WASM, and language assets from this site. Review every recognized word before relying on it.</p></div>
          {busy && progress ? <div className="field" style={{ marginTop: 16 }}><label htmlFor="ocr-progress">{progress.status}{progress.pageNumber ? ` · page ${progress.pageNumber}/${progress.pageCount}` : ''}</label><progress id="ocr-progress" max={1} value={progress.progress} style={{ width: '100%' }} /><small>{Math.round(progress.progress * 100)}%</small></div> : null}
          {error ? <div className="notice notice-error" role="alert">{error}</div> : null}
          {notice ? <div className="notice notice-success" role="status">{notice}</div> : null}
          <div className="form-actions">
            <button className="button button-primary" type="button" onClick={process} disabled={!file || busy || docxBusy || editBusy}>{busy ? 'Recognizing…' : 'Recognize text'}</button>
            <button className="button button-secondary" type="button" onClick={saveText} disabled={!hasText || busy}>Download text (free)</button>
          </div>
        </section>
        <section className="card">
          <h2>OCR output &amp; visual review</h2>
          {!result ? <p className="small muted">Your recognized text, confidence, and layout will appear here.</p> : <>
            <div className="stat"><span>Average confidence</span><strong>{result.confidence}%</strong></div>
            <p className="small muted">Confidence is an OCR estimate, not a correctness guarantee. Edit the text below; the DOCX uses your edits.</p>
            {result.pages.map((page) => <div key={page.pageNumber} style={{ marginTop: 16 }}>
              <h3>Page {page.pageNumber} · {page.confidence}% confidence</h3>
              <p className="small muted">{page.blocks?.length ?? 0} blocks · {page.lines?.length ?? 0} lines · {page.words?.length ?? 0} words{page.width && page.height ? ` · ${page.width}×${page.height}px` : ''}</p>
              <label className="field"><span className="field-label">Proofread page {page.pageNumber}</span><textarea rows={8} value={page.text} readOnly={Boolean(pendingDocx?.downloadStarted || editBusy)} onChange={(event) => { void updatePageText(page.pageNumber, event.target.value); }} /></label>
            </div>)}
            <div className="form-actions"><button className="button button-primary" type="button" onClick={() => void exportDocx()} disabled={!hasText || docxBusy || busy || editBusy}>{docxBusy ? 'Preparing DOCX…' : docxActionLabel}</button></div>
            <p className="small muted">DOCX pricing is charged upfront: 1 credit per 10-page block. This document has {ocrPageCount} recognized page{ocrPageCount === 1 ? '' : 's'} ({ocrCreditCost} credit{ocrCreditCost === 1 ? '' : 's'}). An active Job-Search Pass or an owner-created email-access grant covers it.</p>
            {pendingDocx?.quote && !pendingDocx.authorization ? <div className="export-confirmation" role="group" aria-label="Confirm paid DOCX export">
              <strong>Confirm paid DOCX export</strong>
              <p className="small">No credit has been charged yet. Review the server quote before confirming.</p>
              {pendingDocx.quote.authorizationType === 'entitlement' || pendingDocx.quote.authorizationType === 'free'
                ? <p className="small"><strong>Included access — 0 extra credits.</strong> {pendingDocx.quote.authorizationType === 'free' ? 'Included with owner access.' : pendingDocx.quote.passType?.startsWith('email-access') ? 'This is owner-created email access, not a Job-Search Pass.' : 'An active in-scope pass covers this export.'}</p>
                : <p className="small"><strong>{pendingDocx.quote.chargeCreditCost ?? pendingDocx.quote.creditCost} credit{(pendingDocx.quote.chargeCreditCost ?? pendingDocx.quote.creditCost) === 1 ? '' : 's'} due.</strong> Current balance: {pendingDocx.quote.balance}; credits left after: {pendingDocx.quote.balanceAfter ?? 'not enough credits'}.</p>}
              {!pendingDocx.quote.sufficient ? <div className="notice notice-error" role="alert"><strong>Insufficient credits — nothing charged.</strong><p className="small">Choose <Link href="/billing">credits or an active pass</Link>, then return to refresh the quote.</p></div> : null}
            </div> : null}
            {!session ? <p className="small muted">Paid DOCX export requires an ApplyKit account and credit or active pass. <Link href="/account">Sign in</Link>. Free text download does not.</p> : null}
          </>}
          <div className="divider" />
          <h3>Visual region migration</h3>
          <p className="small muted">Detect heuristic candidates locally, review each one, then export only selected crops. This is not automatic background removal or a guarantee of classification.</p>
          <div className="form-actions"><button className="button button-secondary" type="button" onClick={detectVisualRegions} disabled={!file || visualBusy || busy}>{visualBusy ? 'Analyzing…' : 'Detect visual elements'}</button></div>
          {regions.length ? <ul className="file-list" style={{ marginTop: 12 }}>{regions.map((region) => <li key={region.id}><label className="checkbox-row"><input type="checkbox" checked={region.included && !region.duplicateOf} disabled={Boolean(region.duplicateOf)} onChange={() => toggleRegion(region.id)} /> Page {region.pageNumber} · {region.kind}{region.duplicateOf ? ' · duplicate' : ''}</label><span className="small mono">{Math.round(region.bbox.x0)}, {Math.round(region.bbox.y0)} → {Math.round(region.bbox.x1)}, {Math.round(region.bbox.y1)}</span></li>)}</ul> : null}
          <VisualRegionPreviews pages={analyses} regions={regions} />
          <div className="notice" style={{ marginTop: 16 }}><strong>Reviewed Word reproduction</strong><p className="small">Select images or stamps above, proofread the text, then explicitly approve the review. The reviewed export embeds only those selected crops and uses the same paid-export authorization as the standard DOCX.</p></div>
          <label className="checkbox-row"><input type="checkbox" checked={visualReviewApproved} onChange={(event) => setVisualReviewApproved(event.target.checked)} /> I reviewed the OCR text and selected images/stamps</label>
          <div className="form-actions"><button className="button button-primary" type="button" onClick={() => void exportDocx(true)} disabled={!hasText || !includedRegions || !visualReviewApproved || docxBusy || busy || editBusy || Boolean(pendingDocx)}>{docxBusy ? 'Preparing reviewed DOCX…' : 'Apply detected images/stamps & create reviewed Word document'}</button></div>
          <div className="divider" /><p className="small muted">OCR and visual analysis do not upload your document to ApplyKit, Supabase, or a processing API. Tesseract can misread text, especially on low-quality scans.</p>
        </section>
      </div>
    </div>
  );
}
