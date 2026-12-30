'use client';

import { useEffect, useRef, useState } from 'react';
import { downloadBlob } from '@/lib/image';
import {
  authorizeDownload,
  completeDownload,
  DownloadAuthorizationError,
  quoteDownload,
  releaseDownload,
  isEmailAccessPass,
  type DownloadAuthorization,
  type DownloadQuote,
  type DownloadTool,
} from '@/lib/download-authorization';
import { useSupabaseSession } from '@/lib/use-supabase-session';

export type PaidExportOutput = { blob: Blob; filename: string };
export type PaidExportRequest = {
  tool: DownloadTool;
  specSlug?: string | null;
  unitCount?: number;
  pageCount?: number;
  wordCount?: number;
  targetLanguage?: string;
  outputMode?: 'translated' | 'bilingual';
  glossary?: import('@/lib/translate-text').GlossaryInput[];
  doNotTranslate?: string[];
  /** Unicode source characters for translate_block; never inferred from pages. */
  characterCount?: number;
  /** Changes when the reviewed input changes, preventing accidental reservation reuse. */
  revision?: string;
  /** CV/cover-letter downloads use a no-charge quote before the reservation. */
  confirmBeforeCharge?: boolean;
  documentName?: string;
  getOutput: (authorization: DownloadAuthorization) => Promise<PaidExportOutput>;
};

export type PendingPaidExport = {
  key: string;
  request: PaidExportRequest;
  authorization: DownloadAuthorization;
  downloadStarted: boolean;
  output?: PaidExportOutput;
};

export type PendingPaidExportConfirmation = {
  key: string;
  request: PaidExportRequest;
  quote: DownloadQuote;
};

function requestKey(request: PaidExportRequest) {
  return JSON.stringify([
    request.tool,
    request.specSlug ?? null,
    request.unitCount ?? 1,
    request.pageCount ?? null,
    request.wordCount ?? null,
    request.targetLanguage ?? null,
    request.outputMode ?? null,
    request.glossary ?? null,
    request.doNotTranslate ?? null,
    request.characterCount ?? null,
    request.revision ?? '',
    request.documentName ?? '',
    request.confirmBeforeCharge === true,
  ]);
}

function isCachedConsumed(pending: PendingPaidExport | null): boolean {
  return pending?.authorization.status === 'consumed' && pending.authorization.cached === true;
}

/** Shared preview-to-full-export state machine. Full blobs are created only after authorization. */
export function usePaidExport() {
  const { session } = useSupabaseSession();
  const sessionRef = useRef(session);
  const pendingRef = useRef<PendingPaidExport | null>(null);
  const confirmationRef = useRef<PendingPaidExportConfirmation | null>(null);
  // Keep the key before authorization so a lost response cannot cause a second
  // reservation when the same reviewed export is retried.
  const retryKeyRef = useRef<{ key: string; requestKey: string } | null>(null);
  const busyRef = useRef(false);
  const [pending, setPending] = useState<PendingPaidExport | null>(null);
  const [confirmation, setConfirmation] = useState<PendingPaidExportConfirmation | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => { sessionRef.current = session; }, [session]);
  function updatePending(next: PendingPaidExport | null) {
    pendingRef.current = next;
    setPending(next);
  }
  function updateConfirmation(next: PendingPaidExportConfirmation | null) {
    confirmationRef.current = next;
    setConfirmation(next);
  }

  useEffect(() => () => {
    const current = pendingRef.current;
    if (current?.authorization && !current.downloadStarted && !isCachedConsumed(current) && sessionRef.current) {
      void releaseDownload(sessionRef.current.access_token, current.authorization.downloadId, current.authorization.bundleId).catch(() => undefined);
    }
    // A quote has not reserved or charged anything, so it needs no cleanup.
  }, []);

  async function releasePending(): Promise<boolean> {
    const current = pendingRef.current;
    if (!current) return true;
    if (!sessionRef.current) {
      setError('Sign in again to release the unused export reservation.');
      return false;
    }
    if (current.downloadStarted) {
      setError('Confirm the current download before starting another export.');
      return false;
    }
    if (isCachedConsumed(current)) {
      retryKeyRef.current = null;
      updatePending(null);
      setNotice(current.authorization.bundleId
        ? 'Existing bundle document reservations reused without another charge.'
        : 'Cached report unlock reused without another charge.');
      return true;
    }
    try {
      await releaseDownload(sessionRef.current.access_token, current.authorization.downloadId, current.authorization.bundleId);
      retryKeyRef.current = null;
      updatePending(null);
      setNotice('Unused export reservation released; no credit remains charged.');
      return true;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The unused export reservation could not be released.');
      return false;
    }
  }

  function cancelConfirmation() {
    if (busyRef.current || pendingRef.current) return;
    updateConfirmation(null);
    retryKeyRef.current = null;
    setError('');
    setNotice('Download cancelled. No credit was charged.');
  }

  async function quoteForRequest(request: PaidExportRequest): Promise<PendingPaidExportConfirmation> {
    if (!sessionRef.current) throw new Error('Sign in to review this download charge.');
    const fingerprint = requestKey(request);
    const reusableKey = retryKeyRef.current?.requestKey === fingerprint ? retryKeyRef.current.key : null;
    const key = reusableKey ?? crypto.randomUUID();
    retryKeyRef.current = { key, requestKey: fingerprint };
    const quote = await quoteDownload(sessionRef.current.access_token, {
      tool: request.tool,
      specSlug: request.specSlug,
      unitCount: request.unitCount,
      pageCount: request.pageCount,
      wordCount: request.wordCount,
      characterCount: request.characterCount,
      targetLanguage: request.targetLanguage,
      outputMode: request.outputMode,
      glossary: request.glossary,
      doNotTranslate: request.doNotTranslate,
      revision: request.revision,
    });
    const next = { key, request, quote };
    // The confirmation owns the attempt key from this point onward.
    retryKeyRef.current = null;
    updateConfirmation(next);
    return next;
  }

  /** Reserve (if needed), create the full output, download it, and complete once. */
  async function runExport(request: PaidExportRequest, suppliedKey?: string): Promise<boolean> {
    let current = pendingRef.current;
    try {
      if (current && requestKey(current.request) !== requestKey(request)) {
        if (current.downloadStarted) throw new Error('Confirm the current download before starting another export.');
        if (isCachedConsumed(current)) {
          updatePending(null);
          current = null;
        } else {
          const released = await releasePending();
          if (!released) return false;
          current = null;
        }
      }
      if (!current || current.authorization.status === 'released') {
        const fingerprint = requestKey(request);
        const reusableKey = suppliedKey ?? (current?.authorization.status !== 'released' && retryKeyRef.current?.requestKey === fingerprint
          ? retryKeyRef.current.key
          : null);
        const key = reusableKey ?? crypto.randomUUID();
        retryKeyRef.current = { key, requestKey: fingerprint };
        const authorization = await authorizeDownload(sessionRef.current!.access_token, {
          tool: request.tool,
          specSlug: request.specSlug,
          unitCount: request.unitCount,
          pageCount: request.pageCount,
          wordCount: request.wordCount,
          characterCount: request.characterCount,
          targetLanguage: request.targetLanguage,
          outputMode: request.outputMode,
          glossary: request.glossary,
          doNotTranslate: request.doNotTranslate,
          revision: request.revision,
          idempotencyKey: key,
        });
        const reusableCachedReport = authorization.status === 'consumed' && authorization.cached === true;
        if (authorization.status !== 'reserved' && !reusableCachedReport) {
          retryKeyRef.current = null;
          throw new Error('This export key has already been used. Start a new export if needed.');
        }
        current = { key, request, authorization, downloadStarted: false };
        // The pending reservation now owns the key; the retry ref is only needed
        // until an authorization response (or a reservation) is available.
        retryKeyRef.current = null;
        updatePending(current);
      } else {
        current = { ...current, request };
        updatePending(current);
      }

      if (!current.downloadStarted) {
        // This callback is intentionally after authorization. No PDF/ZIP blob is
        // created in preview state or placed in client state before this point.
        const output = current.output ?? await request.getOutput(current.authorization);
        downloadBlob(output.blob, output.filename);
        current = { ...current, output, downloadStarted: true };
        updatePending(current);
      }
      await completeDownload(sessionRef.current!.access_token, current.authorization.downloadId, current.authorization.bundleId);
      const authorizationType = current.authorization.authorizationType;
      const emailAccess = isEmailAccessPass(current.authorization.passType);
      const reusedCachedReport = isCachedConsumed(current);
      retryKeyRef.current = null;
      updatePending(null);
      if (confirmationRef.current && requestKey(confirmationRef.current.request) === requestKey(request)) {
        updateConfirmation(null);
      }
      setNotice(reusedCachedReport
        ? current.authorization.bundleId
          ? 'Bundle downloaded. The existing document reservations were reused without another charge.'
          : 'Cached report downloaded. The existing unlock was reused without another charge.'
        : authorizationType === 'free'
          ? 'Full export downloaded with the existing authorization.'
          : authorizationType === 'entitlement'
            ? emailAccess
              ? current.authorization.bundleId
                ? 'CV + cover-letter ZIP downloaded with email access; 0 extra credits were charged.'
                : 'Full export downloaded with email access; no credits were charged.'
              : current.authorization.bundleId
                ? 'CV + cover-letter ZIP downloaded with your in-scope Pass; 0 extra credits were charged.'
                : 'Full export downloaded with your in-scope pass; no credits were charged.'
            : `Full export downloaded. ${current.authorization.chargeCreditCost ?? current.authorization.creditCost} credit${(current.authorization.chargeCreditCost ?? current.authorization.creditCost) === 1 ? '' : 's'} charged for this export.`);
      return true;
    } catch (caught) {
      if (current?.downloadStarted) {
        // The file was already handed to the browser. Keep its pending output
        // and reservation, but replace the stale charge confirmation with a
        // single retry action that only completes the existing reservation.
        if (confirmationRef.current && requestKey(confirmationRef.current.request) === requestKey(request)) {
          updateConfirmation(null);
        }
        setError('The download started, but completion could not be confirmed. Retry the same export to confirm it without charging again.');
      } else {
        if (current?.authorization && !isCachedConsumed(current)) {
          try {
            await releaseDownload(sessionRef.current!.access_token, current.authorization.downloadId, current.authorization.bundleId);
            retryKeyRef.current = null;
            updatePending(null);
            if (confirmationRef.current && requestKey(confirmationRef.current.request) === requestKey(request)) {
              updateConfirmation(null);
            }
          } catch { /* Keep the reservation for a safe retry/reconciliation. */ }
        } else if (caught instanceof DownloadAuthorizationError && caught.status === 409 && !current?.authorization) {
          // A released/used key cannot be retried successfully. A network failure
          // is not an HTTP 409, so it deliberately retains the key for reconciliation.
          retryKeyRef.current = null;
          if (suppliedKey && confirmationRef.current) updateConfirmation(null);
        }
        if (caught instanceof DownloadAuthorizationError && caught.status === 402) {
          const existing = confirmationRef.current;
          if (!current?.authorization && suppliedKey && existing
            && requestKey(existing.request) === requestKey(request)) {
            // The quote was stale when authorization ran. Keep the confirmation
            // open in its insufficient state so the billing and Pass links remain
            // available instead of hiding the recovery path with a generic error.
            retryKeyRef.current = null;
            updateConfirmation({
              ...existing,
              quote: { ...existing.quote, sufficient: false, balanceAfter: null },
            });
          }
          setError('This download needs credits or an in-scope active pass. Nothing was charged; your preview remains free. Choose credits or a Pass to continue.');
        } else {
          setError(caught instanceof Error ? caught.message : 'The full export could not be authorized.');
        }
      }
      return false;
    }
  }

  async function exportPaid(request: PaidExportRequest): Promise<boolean> {
    if (busyRef.current) return false;
    if (!sessionRef.current) {
      setError('Sign in or create an account to download this document. Your full readable preview remains available.');
      return false;
    }
    busyRef.current = true;
    setBusy(true); setError(''); setNotice('');
    try {
      if (!request.confirmBeforeCharge) return await runExport(request);

      const fingerprint = requestKey(request);
      const existing = confirmationRef.current;
      if (existing && requestKey(existing.request) === fingerprint) {
        if (!existing.quote.sufficient) {
          setError('You do not have enough credits for this document. Nothing was charged. Choose credits, an active in-scope pass, or an owner-created email-access grant.');
          return false;
        }
        const completed = await runExport(request, existing.key);
        if (completed) updateConfirmation(null);
        return completed;
      }
      if (existing) updateConfirmation(null);

      // If a previous confirmation response was lost, resume its reservation
      // instead of asking for another quote or creating another charge.
      const current = pendingRef.current;
      if (current && requestKey(current.request) === fingerprint
        && (current.downloadStarted || current.authorization.status === 'reserved' || isCachedConsumed(current))) {
        // A consumed cached reservation can also have a lost completion response.
        // Resume it directly; releasing it here would incorrectly refuse a file
        // that has already been handed to the browser.
        return await runExport(request);
      }
      if (current) {
        const released = await releasePending();
        if (!released) return false;
      }

      const next = await quoteForRequest(request);
      if (!next.quote.sufficient) {
        setError('You do not have enough credits for this document. Nothing was charged. Choose credits, an active in-scope pass, or an owner-created email-access grant.');
      }
      // The first click only obtains a quote. The confirmation button calls
      // exportPaid again with the same attempt key and reserves the credit.
      return false;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The download quote could not be completed.');
      return false;
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  return {
    session,
    pending,
    confirmation,
    busy,
    error,
    notice,
    exportPaid,
    releasePending,
    cancelConfirmation,
    clearError: () => setError(''),
    clearNotice: () => setNotice(''),
  };
}
