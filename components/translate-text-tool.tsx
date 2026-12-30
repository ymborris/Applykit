'use client';

import Link from 'next/link';
import { ChangeEvent, useEffect, useMemo, useState } from 'react';
import { firstDocumentPreview, extractDocumentText, type ExtractedDocumentText } from '@/lib/document-text';
import {
  TRANSLATE_ACCOUNT_DAILY_CHARS,
  TRANSLATE_ACCOUNT_MAX_CHARS,
  TRANSLATE_GUEST_MAX_CHARS,
  TRANSLATE_LANGUAGES,
  detectSourceLanguage,
  languageName,
  quoteTranslateText,
  translateMarginCreditCost,
  unicodeLength,
  type GlossaryInput,
  type TranslateQuote,
} from '@/lib/translate-text';
import { translateSourceRevision } from '@/lib/translate-revision';
import { useSupabaseSession } from '@/lib/use-supabase-session';
import { PaidExportButton } from '@/components/paid-export-button';

type Mode = 'text' | 'document' | 'image';
type OutputMode = 'translated' | 'bilingual';

function glossaryFromText(value: string): GlossaryInput[] {
  return value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).map((line): GlossaryInput => {
    const separator = line.indexOf('=>');
    if (separator < 0) return line;
    return { source: line.slice(0, separator).trim(), target: line.slice(separator + 2).trim() };
  });
}

function doNotTranslateFromText(value: string): string[] {
  return [...new Set(value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean))];
}

/** Cuts the text at the last sentence end (fallback: word end) within the allowance. */
function cutToAllowance(text: string, allowance: number): string {
  if (unicodeLength(text) <= allowance) return text;
  let cut = text.slice(0, allowance);
  const lastStop = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '), cut.lastIndexOf('\n'));
  if (lastStop > allowance * 0.5) cut = cut.slice(0, lastStop + 1);
  else {
    const lastSpace = cut.lastIndexOf(' ');
    if (lastSpace > allowance * 0.5) cut = cut.slice(0, lastSpace);
  }
  return cut;
}

function countWordsApprox(text: string): number {
  return text.split(/\s+/).filter(Boolean).length;
}

function glossaryToText(terms: GlossaryInput[]): string {
  return terms.map((entry) => typeof entry === 'string' ? entry : `${entry.source} => ${entry.target}`).join('\n');
}

export function TranslateTextTool({ initialMode = 'text' }: { initialMode?: Mode }) {
  const { session } = useSupabaseSession();
  const [mode, setMode] = useState<Mode>(initialMode);
  const [source, setSource] = useState('');
  const [target, setTarget] = useState('fr');
  const [outputMode, setOutputMode] = useState<OutputMode>('translated');
  const [translated, setTranslated] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [document, setDocument] = useState<ExtractedDocumentText | null>(null);
  const [glossaryText, setGlossaryText] = useState('');
  const [doNotTranslateText, setDoNotTranslateText] = useState('');
  const [revision, setRevision] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [partialNotice, setPartialNotice] = useState('');

  const selectedText = mode === 'text' ? source : document?.text ?? '';
  const glossary = useMemo(() => glossaryFromText(glossaryText), [glossaryText]);
  const doNotTranslate = useMemo(() => doNotTranslateFromText(doNotTranslateText), [doNotTranslateText]);
  const quoteResult = useMemo<{ quote: TranslateQuote | null; error: string }>(() => {
    if (mode !== 'text' || !selectedText) return { quote: null, error: '' };
    try {
      // No measured provider cost is invented in the browser. The server remains
      // the final activation and tariff authority for paid output.
      return { quote: quoteTranslateText({ text: selectedText, account: Boolean(session), measuredCostUsd: null }), error: '' };
    } catch (caught) {
      return { quote: null, error: caught instanceof Error ? caught.message : 'Invalid source text.' };
    }
  }, [mode, selectedText, session]);
  const quote = quoteResult.quote;

  useEffect(() => {
    let active = true;
    setRevision('');
    if (!selectedText) return () => { active = false; };
    void translateSourceRevision({ text: selectedText, targetLanguage: target, outputMode, glossary, doNotTranslate })
      .then((hash) => { if (active) setRevision(hash); })
      .catch((caught) => { if (active) setError(caught instanceof Error ? caught.message : 'Could not prepare the secure retry binding.'); });
    return () => { active = false; };
  }, [selectedText, target, outputMode, glossary, doNotTranslate]);

  function authHeaders(): Record<string, string> {
    return session ? { Authorization: `Bearer ${session.access_token}` } : {};
  }

  function changeMode(next: Mode) {
    setMode(next); setError(''); setTranslated(''); setPartialNotice(''); setDocument(null); setFile(null);
  }

  async function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    const selected = event.target.files?.[0];
    setError(''); setTranslated(''); setPartialNotice(''); setDocument(null); setFile(selected ?? null);
    if (!selected) return;
    setBusy(true);
    try {
      const result = await extractDocumentText(selected, selected.name);
      setDocument(result);
    } catch (caught) {
      setFile(null);
      setError(caught instanceof Error ? caught.message : 'This file could not be read.');
    } finally { setBusy(false); }
  }

  async function makePreview() {
    if (!document) return;
    if (!session) { setError('Sign in or create a free account to use the document preview.'); return; }
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/translate/preview', {
        method: 'POST',
        headers: { ...authHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: firstDocumentPreview(document), targetLanguage: target, outputMode: 'translated',
          glossary, doNotTranslate,
        }),
      });
      const body = await response.json().catch(() => ({})) as { translatedText?: string; error?: string };
      if (!response.ok) throw new Error(body.error ?? 'Preview is unavailable.');
      if (typeof body.translatedText !== 'string') throw new Error('The preview response was invalid.');
      setTranslated(body.translatedText);
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Preview failed.'); }
    finally { setBusy(false); }
  }

  async function runFreeTranslation() {
    if (!selectedText) { setError('Enter source text first.'); return; }
    setBusy(true); setError('');
    try {
      // Partial free translation: when the text exceeds the per-request free
      // allowance, translate the first allowed chunk (cut at a sentence
      // boundary) and say exactly what was translated and what remains. The
      // server-side allowance accounting is unchanged and still enforced.
      const allowance = session ? TRANSLATE_ACCOUNT_MAX_CHARS : TRANSLATE_GUEST_MAX_CHARS;
      const total = unicodeLength(selectedText);
      const chunk = total > allowance ? cutToAllowance(selectedText, allowance) : selectedText;
      const response = await fetch('/api/translate/free', {
        method: 'POST',
        headers: { ...authHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: chunk, targetLanguage: target, outputMode, glossary, doNotTranslate }),
      });
      const body = await response.json().catch(() => ({})) as { translatedText?: string; error?: string };
      if (!response.ok) throw new Error(body.error ?? 'Free translation is unavailable.');
      if (typeof body.translatedText !== 'string') throw new Error('The translation response was invalid.');
      setTranslated(body.translatedText);
      if (total > allowance) {
        const remaining = total - unicodeLength(chunk);
        setPartialNotice(
          `We translated only the first ${unicodeLength(chunk).toLocaleString('en-US')} of ${total.toLocaleString('en-US')} Unicode characters ` +
          `(about ${countWordsApprox(chunk).toLocaleString('en-US')} of ${countWordsApprox(selectedText).toLocaleString('en-US')} words) of your text — your free allowance. ` +
          `To translate the remaining ${remaining.toLocaleString('en-US')} characters (about ${countWordsApprox(selectedText.slice(chunk.length)).toLocaleString('en-US')} words), ` +
          `purchase credits or use an active in-scope pass on the paid Translate & Text block.`,
        );
      } else {
        setPartialNotice('');
      }
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Translation failed.'); }
    finally { setBusy(false); }
  }

  async function loadGlossary() {
    if (!session) { setError('Sign in to load a saved glossary.'); return; }
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/translate/glossary', { headers: authHeaders() });
      const body = await response.json().catch(() => ({})) as { terms?: GlossaryInput[]; doNotTranslate?: string[]; error?: string };
      if (!response.ok) throw new Error(body.error ?? 'The saved glossary could not be loaded.');
      setGlossaryText(glossaryToText(body.terms ?? []));
      setDoNotTranslateText((body.doNotTranslate ?? []).join('\n'));
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'The glossary could not be loaded.'); }
    finally { setBusy(false); }
  }

  async function saveGlossary() {
    if (!session) { setError('Sign in to save a glossary.'); return; }
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/translate/glossary', {
        method: 'PUT', headers: { ...authHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ terms: glossary, doNotTranslate }),
      });
      const body = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(body.error ?? 'The glossary could not be saved.');
      setError('');
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'The glossary could not be saved.'); }
    finally { setBusy(false); }
  }

  const detected = source ? detectSourceLanguage(source) : null;
  const canUseFree = quote?.mode === 'free' && outputMode === 'translated';
  const paidTextRequired = mode === 'text' && Boolean(selectedText) && !canUseFree;

  return <div>
    <div className="notice notice-primary">
      <strong>Translate & Text — one hub</strong>
      <p>Translate pasted text with Unicode block accounting: the approved provider tariff is 1–2 credits per 10,000 source characters, subject to the measured-cost margin gate. The first document preview is limited to one page or 10,000-character block.</p>
      <p className="small">Guests: up to {TRANSLATE_GUEST_MAX_CHARS.toLocaleString('en-US')} characters/request with IP limits. Accounts: up to {TRANSLATE_ACCOUNT_MAX_CHARS.toLocaleString('en-US')} per request and {TRANSLATE_ACCOUNT_DAILY_CHARS.toLocaleString('en-US')} free characters/day. Larger jobs require sign-in and paid authorization.</p>
      <p className="small"><strong>Do not upload secrets, passwords, private keys, or confidential personal data.</strong> Full document/image layout translation remains locked until its provider and layout-sample reviews pass.</p>
    </div>
    <div className="card" style={{ marginTop: 18 }}>
      <div className="field"><label htmlFor="translate-mode">Translate mode</label><select id="translate-mode" value={mode} onChange={(event) => changeMode(event.target.value as Mode)}><option value="text">Text / Feed</option><option value="document">Document / Spreadsheet / Presentation</option><option value="image">Image</option></select></div>
      <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))' }}>
        <div className="field"><label htmlFor="translate-source">Detect source</label><input id="translate-source" value={detected ? `${detected.name} (${detected.confidence})` : 'Detect automatically'} readOnly /></div>
        <div className="field"><label htmlFor="translate-target">Translate to</label><select id="translate-target" value={target} onChange={(event) => { setTarget(event.target.value); setTranslated(''); }}>{TRANSLATE_LANGUAGES.map((language) => <option key={language.code} value={language.code}>{language.name}</option>)}</select></div>
        <div className="field"><label htmlFor="translate-output">Output</label><select id="translate-output" value={outputMode} onChange={(event) => { setOutputMode(event.target.value as OutputMode); setTranslated(''); }}><option value="translated">Translated only</option><option value="bilingual">Source + translation (paid)</option></select></div>
      </div>
      {mode === 'text' ? <div className="field" style={{ marginTop: 16 }}><label htmlFor="translate-source-text">Source text</label><textarea id="translate-source-text" rows={14} value={source} onChange={(event) => { setSource(event.target.value); setTranslated(''); }} placeholder="Paste text, or prepare a feed with CSV/XLSX column selection…" /><p className="small muted">Unicode characters: {unicodeLength(source).toLocaleString('en-US')}. URLs, product codes, markup, placeholders, and protected terms are masked during translation.</p></div> : <div className="field" style={{ marginTop: 16 }}><label className="upload-zone"><strong>{file ? file.name : 'Choose a document or image'}</strong><span>PDF, DOCX, XLSX, PPTX, TXT, MD, HTML, CSV, JPG, PNG · max 25 MB</span><input type="file" accept=".pdf,.docx,.xlsx,.pptx,.txt,.md,.html,.csv,.jpg,.jpeg,.png" onChange={(event) => { void chooseFile(event); }} /></label></div>}
      <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit,minmax(240px,1fr))', marginTop: 16 }}>
        <div className="field"><label htmlFor="translate-glossary">Glossary (one term or source =&gt; target per line)</label><textarea id="translate-glossary" rows={4} value={glossaryText} onChange={(event) => setGlossaryText(event.target.value)} placeholder={'ApplyKit\nAcme Corp => Acme Corporation'} /></div>
        <div className="field"><label htmlFor="translate-dnt">Do not translate (one term per line)</label><textarea id="translate-dnt" rows={4} value={doNotTranslateText} onChange={(event) => setDoNotTranslateText(event.target.value)} placeholder={'SKU-ABC-123\nApplyKit'} /></div>
      </div>
      <div className="form-actions" style={{ marginTop: 12 }}><button className="button button-secondary button-small" type="button" disabled={busy || !session} onClick={() => { void loadGlossary(); }}>Load saved glossary</button><button className="button button-secondary button-small" type="button" disabled={busy || !session} onClick={() => { void saveGlossary(); }}>Save glossary</button></div>
      {busy ? <div className="notice" style={{ marginTop: 16 }}>Reading or processing locally…</div> : null}
      {error || quoteResult.error ? <div className="notice notice-warning" role="alert" style={{ marginTop: 16 }}>{error || quoteResult.error}{/image-only/i.test(error || quoteResult.error) ? <p><Link href="/pdf/ocr">Continue to OCR</Link></p> : null}</div> : null}
      {partialNotice ? <div className="notice notice-warning" role="status"><strong>Free allowance used — partial translation.</strong><p className="small">{partialNotice} <Link href="/pricing">Open pricing</Link>.</p></div> : null}
      {quote ? <div className="notice" style={{ marginTop: 16 }}><strong>{quote.characters.toLocaleString('en-US')} Unicode characters → {quote.blocks} block{quote.blocks === 1 ? '' : 's'} → {quote.mode === 'free' ? 'free on-screen allowance' : quote.creditCost === null ? 'locked pending measured provider cost' : `${quote.creditCost} credit${quote.creditCost === 1 ? '' : 's'} before coverage`}</strong><p className="small">{quote.reason} Current provider margin result: {translateMarginCreditCost(null) === null ? 'LOCKED — no measured cost' : 'review required'}.</p></div> : null}
      {document ? <div className="notice" style={{ marginTop: 16 }}><strong>Free account-gated preview: first page or first 10,000-character block</strong><p className="small">{document.text ? `${unicodeLength(document.text).toLocaleString('en-US')} source characters extracted locally.` : ''} Maximum 3 previews/account/day plus IP limits. No preview download. Full layout export is not enabled by text extraction alone.</p><button className="button button-secondary" disabled={busy || !session} onClick={() => { void makePreview(); }}>Get free preview</button>{!session ? <p className="small"><Link href="/account">Sign in or create an account</Link> for preview.</p> : null}</div> : null}
      {mode === 'text' ? <div style={{ marginTop: 16 }}>
        {canUseFree ? <button className="button button-primary" disabled={busy} onClick={() => { void runFreeTranslation(); }}>Translate source text — free</button> : null}
        {paidTextRequired ? <PaidExportButton
          tool="translate_block"
          characterCount={unicodeLength(selectedText)}
          targetLanguage={target}
          outputMode={outputMode}
          glossary={glossary}
          doNotTranslate={doNotTranslate}
          revision={revision}
          disabled={busy || !revision}
          label={`Authorize full translation — ${quote?.blocks ?? Math.ceil(unicodeLength(selectedText) / 10_000)} block${(quote?.blocks ?? Math.ceil(unicodeLength(selectedText) / 10_000)) === 1 ? '' : 's'}`}
          busyLabel="Authorizing and translating…"
          documentName="translated text"
          confirmBeforeCharge
          getOutput={async (authorization) => {
            if (!revision) throw new Error('Wait for the secure retry binding to be prepared.');
            const response = await fetch('/api/translate', {
              method: 'POST',
              headers: { ...authHeaders(), 'Content-Type': 'application/json' },
              body: JSON.stringify({
                downloadId: authorization.downloadId, text: selectedText, targetLanguage: target,
                outputMode, glossary, doNotTranslate, revision,
              }),
            });
            const body = await response.json().catch(() => ({})) as { translatedText?: string; error?: string };
            if (!response.ok) throw new Error(body.error ?? 'The translation provider could not complete this job.');
            if (typeof body.translatedText !== 'string' || !body.translatedText.trim()) throw new Error('The provider returned an empty translation.');
            setTranslated(body.translatedText);
            return { blob: new Blob([body.translatedText], { type: 'text/plain' }), filename: 'applykit-translation.txt' };
          }}
        /> : null}
        {selectedText && !revision ? <p className="small muted">Preparing the secure retry binding…</p> : null}
      </div> : null}
      {translated ? <section style={{ marginTop: 24 }}><h2>Translation result</h2><textarea aria-label="Translation result" rows={14} value={translated} readOnly /><p className="small muted">Best-effort output. Names, numbers, URLs, and complex formatting must be reviewed.</p></section> : null}
      <p className="small" style={{ marginTop: 18 }}>Need replacements instead? <Link href="/pdf/edit">Edit PDF text</Link> · <Link href="/translate/document">Document mode</Link> · <Link href="/translate/image">Image mode</Link></p>
    </div>
  </div>;
}

export function TranslateDocumentPageTool() {
  return <TranslateTextTool initialMode="document" />;
}

export function TranslateImagePageTool() {
  return <TranslateTextTool initialMode="image" />;
}

export function TranslateFeedNotice() {
  return <div className="notice"><strong>Feed mode:</strong> CSV/XLSX column selection is required. Structure and unselected columns are preserved; saved glossary supports up to 200 terms and do-not-translate entries. XML/JSON text-node extraction is Phase 2.</div>;
}

export function TranslatePaidDownload({ text, targetLanguage, outputMode = 'translated', revision, glossary = [], doNotTranslate = [] }: {
  text: string;
  targetLanguage: string;
  outputMode?: OutputMode;
  revision: string;
  glossary?: GlossaryInput[];
  doNotTranslate?: string[];
}) {
  const { session } = useSupabaseSession();
  const blocks = Math.ceil(unicodeLength(text) / 10_000);
  return <PaidExportButton
    tool="translate_block"
    characterCount={unicodeLength(text)}
    targetLanguage={targetLanguage}
    outputMode={outputMode}
    glossary={glossary}
    doNotTranslate={doNotTranslate}
    revision={revision}
    disabled={!revision}
    label={`Download translation — ${blocks} block${blocks === 1 ? '' : 's'}`}
    confirmBeforeCharge
    getOutput={async (authorization) => {
      if (!session) throw new Error('Sign in again before downloading the translation.');
      const response = await fetch('/api/translate', {
        method: 'POST',
        headers: { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ downloadId: authorization.downloadId, text, targetLanguage, outputMode, glossary, doNotTranslate, revision }),
      });
      const body = await response.json().catch(() => ({})) as { translatedText?: string; error?: string };
      if (!response.ok) throw new Error(body.error ?? 'Translation failed.');
      if (typeof body.translatedText !== 'string') throw new Error('The translation response was invalid.');
      return { blob: new Blob([body.translatedText], { type: 'text/plain' }), filename: 'applykit-translation.txt' };
    }}
  />;
}

export function TranslateLanguageLabel({ code }: { code: string }) {
  return <>{languageName(code)}</>;
}
