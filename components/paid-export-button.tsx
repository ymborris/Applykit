'use client';

import Link from 'next/link';
import { usePaidExport, type PaidExportOutput, type PaidExportRequest } from '@/lib/use-paid-export';
import { isEmailAccessPass, type DownloadTool } from '@/lib/download-authorization';

type Props = Omit<PaidExportRequest, 'getOutput'> & {
  getOutput: (authorization: import('@/lib/download-authorization').DownloadAuthorization) => Promise<PaidExportOutput>;
  disabled?: boolean;
  label: string;
  busyLabel?: string;
  className?: string;
  onComplete?: () => void;
};

export function PaidExportButton({
  tool, specSlug, unitCount, pageCount, wordCount, characterCount, revision,
  targetLanguage, outputMode, glossary, doNotTranslate, getOutput, disabled,
  confirmBeforeCharge = true, documentName, label, busyLabel = 'Authorizing…', className = 'button button-primary', onComplete,
}: Props) {
  const {
    session, pending, confirmation, busy, error, notice,
    exportPaid, cancelConfirmation,
  } = usePaidExport();
  const request: PaidExportRequest = {
    tool: tool as DownloadTool,
    specSlug, unitCount, pageCount, wordCount, characterCount, revision,
    targetLanguage, outputMode, glossary, doNotTranslate,
    confirmBeforeCharge, documentName, getOutput,
  };
  const buttonLabel = busy
    ? busyLabel
    : pending?.downloadStarted
      ? 'Confirm download'
      : pending
        ? 'Retry full export'
        : label;
  const quote = confirmation?.quote;
  const isBundle = quote?.tool === 'application-bundle-export';
  const nominalCost = quote?.creditCost ?? 1;
  const amountDue = quote?.chargeCreditCost ?? nominalCost;
  const emailAccess = isEmailAccessPass(quote?.passType);
  const jobSearchTool = ['passport-full', 'ai-background-full', 'pdf-ocr-docx', 'cv-export', 'cover-letter-export', 'application-bundle-export', 'edit_pdf', 'translate_block'].includes(tool);
  const passName = quote?.passType === 'seller-pro' ? 'Seller Pro'
    : quote?.passType === 'general-pass' ? 'General Pass'
      : quote?.passType === 'student-pass' ? 'Student Pass'
        : jobSearchTool ? 'Job-Search Pass' : 'in-scope pass';
  const entitlementCoverage = emailAccess
    ? isBundle ? 'Covered by email access — 0 extra credits for the CV and cover letter.' : 'Covered by owner-created email access — no credits charged.'
    : isBundle ? 'Covered by Job-Search Pass — 0 extra credits for the CV and cover letter.'
      : quote?.passType === 'seller-pro' ? 'Covered by Seller Pro — no credits charged.'
        : jobSearchTool ? 'Covered by Job-Search Pass — Included in your Pass.' : 'Covered by your active in-scope pass — no credits charged.';
  const chargeLabel = quote?.authorizationType === 'free'
    ? 'Included with owner access'
    : quote?.authorizationType === 'entitlement'
      ? emailAccess
        ? isBundle ? '0 extra credits — email access covers both documents' : 'Included with email access'
        : isBundle ? '0 extra credits — both documents covered' : `Included with ${passName}`
      : `${amountDue} credit${amountDue === 1 ? '' : 's'} due`;

  async function run() {
    const completed = await exportPaid(request);
    if (completed) onComplete?.();
  }

  return <div className="paid-export">
    {!confirmation ? <button className={className} type="button" disabled={disabled || busy || !session} onClick={() => { void run(); }}>{buttonLabel}</button> : null}
    {confirmation && quote ? <div className="export-confirmation" role="group" aria-label={`Confirm ${documentName || 'document'} download`}>
      <strong>Confirm {documentName || 'document'} download</strong>
      <p className="small">Document: {documentName || tool}</p>
      {quote.tool === 'translate_block' ? <div className="notice" style={{ marginTop: 12 }}>
        <strong>{quote.characterCount?.toLocaleString('en-US') ?? '—'} Unicode characters → {quote.blocks ?? '—'} block{quote.blocks === 1 ? '' : 's'} → {quote.creditCost} credit{quote.creditCost === 1 ? '' : 's'} before coverage</strong>
        <p className="small">Pass caps use these blocks. A cap-exhausted pass falls back to credits with ledger reason <code>pass_cap_fallback</code>; it is never a hard denial.</p>
      </div> : null}
      {quote.capFallback ? <p className="small notice notice-warning">The applicable pass cap is exhausted. The exact credit charge will be shown below; no hard denial was applied.</p> : null}
      {!quote.sufficient ? <div className="notice notice-error" role="alert">
        <strong>Insufficient credits — nothing charged.</strong>
        <p className="small">Choose <Link href="/billing">buy credits</Link> or an active <Link href="/billing">{passName}</Link>, or use an owner-created email-access grant.</p>
      </div> : quote.authorizationType === 'free' ? <>
        <p className="small"><strong>Included with owner-created access — no credits charged.</strong></p>
      </> : quote.authorizationType === 'entitlement' ? <>
        <p className="small"><strong>{entitlementCoverage}</strong></p>
        <p className="small muted">Current balance: {quote.balance}; credits left after: {quote.balanceAfter}. No additional document charge.</p>
      </> : <>
        <p className="small">Cost: <strong>{chargeLabel}</strong></p>
        {isBundle ? <p className="small muted">Bundle total before Pass coverage: {nominalCost} credits (1 for the CV + 1 for the cover letter). No bundle discount; any covered document costs 0 extra.</p> : null}
        <p className="small muted">Current balance: {quote.balance}. Credits left after: {quote.balanceAfter ?? 'not enough credits'}.</p>
      </>}
      {quote.sufficient ? <button className="button button-primary button-small" type="button" onClick={() => { void run(); }} disabled={busy}>
        {busy ? busyLabel : quote.authorizationType === 'free'
          ? 'Included with owner access — download'
          : quote.authorizationType === 'entitlement'
          ? emailAccess ? 'Included with email access — download' : `Included with ${passName} — download`
          : `Confirm & download — ${chargeLabel}`}
      </button> : null}
      <button className="button button-secondary button-small" type="button" onClick={cancelConfirmation} disabled={busy}>Cancel</button>
    </div> : null}
    {error ? <div className="notice notice-error" role="alert">{error}</div> : null}
    {notice ? <div className="notice notice-success" role="status">{notice}</div> : null}
    {!session ? <div className="notice notice-primary"><strong>Sign up to download</strong><p className="small">Guests can review the full readable preview, but downloads require an ApplyKit account. <Link href="/account">Sign in or create an account</Link>.</p></div> : null}
  </div>;
}
