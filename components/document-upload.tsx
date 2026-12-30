'use client';

import { useRef, useState } from 'react';
import { Icon } from '@/components/icons';
import { formatBytes } from '@/lib/image';
import type { Profile } from '@/lib/profile';
import {
  extractDocumentLocally,
  type ExtractableProfileField,
  type ExtractedDocument,
} from '@/lib/document-upload';

const fieldLabels: Record<ExtractableProfileField, string> = {
  fullName: 'Full name',
  email: 'Email',
  phone: 'Phone',
  location: 'Location',
  profession: 'Profession',
  headline: 'Headline',
  summary: 'Profile summary',
  experience: 'Experience / duties',
  skills: 'Skills',
  education: 'Education (manual review)',
};

function supported(file: File): boolean {
  const name = file.name.toLowerCase();
  return file.type === 'application/pdf'
    || file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    || file.type.startsWith('image/')
    || file.type.startsWith('text/')
    || /\.(pdf|docx|txt|md|png|jpe?g|webp|gif|bmp|avif)$/i.test(name);
}

export function DocumentUploadPanel({ onAutoFill, onApprove, approvalStatus, variant = 'cv' }: {
  onAutoFill: (fields: Partial<Profile>) => void;
  onApprove: () => void;
  approvalStatus: 'none' | 'pending' | 'approved';
  /** Cover-letter mode reuses the same resume extraction for parity. */
  variant?: 'cv' | 'cover-letter';
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [results, setResults] = useState<ExtractedDocument[]>([]);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [dragging, setDragging] = useState(false);
  const approved = approvalStatus === 'approved';

  function chooseFiles(selectedFiles: FileList | File[] | null) {
    const next = selectedFiles ? Array.from(selectedFiles) : [];
    setError(''); setNotice(''); setResults([]);
    if (!next.length) { setFiles([]); return; }
    if (next.length > 5) { setError('Choose up to five documents at a time.'); setFiles([]); return; }
    if (next.some((file) => !supported(file))) { setError('Choose PDF, DOCX, TXT, or image documents.'); setFiles([]); return; }
    if (next.some((file) => file.size > 10 * 1024 * 1024)) { setError('Keep each document below 10 MB for local processing.'); setFiles([]); return; }
    setFiles(next);
  }

  async function extract() {
    if (!files.length || busy) return;
    setBusy(true); setError(''); setNotice(''); setResults([]);
    const extracted: ExtractedDocument[] = [];
    try {
      for (let index = 0; index < files.length; index += 1) {
        const file = files[index];
        setStatus(`Reading ${file.name} (${index + 1} of ${files.length})`);
        try {
          extracted.push(await extractDocumentLocally(file, setStatus));
        } catch (caught) {
          setError(`${file.name}: ${caught instanceof Error ? caught.message : 'could not be read'}`);
        }
      }
      setResults(extracted);
      const combined = extracted.reduce<Partial<Profile>>((current, result) => ({ ...current, ...result.candidates }), {});
      if (Object.keys(combined).length) {
        // Populate the form immediately, but keep the import in a pending
        // review state until the visitor explicitly approves it below.
        onAutoFill(combined);
        setNotice('Extracted fields were auto-filled. Review them in the form below, then approve the import before saving or downloading.');
      } else {
        setNotice('Extraction complete locally. No labeled CV fields were found; review the text and enter details manually.');
      }
      if (!extracted.length && !error) setError('No readable text was found in the selected documents.');
    } finally {
      setBusy(false); setStatus('');
    }
  }

  const merged = results.reduce<Partial<Profile>>((current, result) => ({ ...current, ...result.candidates }), {});
  const entries = Object.entries(merged) as Array<[ExtractableProfileField, string]>;

  function approve() {
    if (!entries.length) return;
    onApprove();
    setNotice('Import approved. The auto-filled fields are ready for your final review and download.');
  }

  function clear() {
    setFiles([]); setResults([]); setError(''); setNotice(''); setStatus('');
    if (inputRef.current) inputRef.current.value = '';
  }

  return (
    <section className="card document-upload-panel">
      <div className="card-heading-row">
        <div><span className="eyebrow">LOCAL DOCUMENT IMPORT</span><h2>Upload documents to review</h2></div>
        <Icon name="upload" className="card-heading-icon" />
      </div>
      <p className="small">Upload your CV, resume, or another document. Text is extracted in this browser using PDF text, DOCX parsing, plain text, or local OCR. <strong>Document contents are never sent to an AI provider.</strong></p>
      <label
        className={`upload-zone ${dragging ? 'upload-zone-active' : ''}`}
        onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => { event.preventDefault(); setDragging(false); chooseFiles(event.dataTransfer.files); }}
      >
        <Icon name="document" />
        <strong>{files.length ? `${files.length} document${files.length === 1 ? '' : 's'} selected` : variant === 'cover-letter' ? 'Choose or drop your CV / resume' : 'Choose or drop documents'}</strong>
        <span>PDF, DOCX, TXT, JPG, PNG, WebP, or another supported file · up to 5 files, 10 MB each</span>
        <input ref={inputRef} type="file" accept=".pdf,.docx,image/*,application/pdf" multiple onChange={(event) => chooseFiles(event.target.files)} />
      </label>
      {files.length ? <ul className="file-list">{files.map((file, index) => <li key={`${file.name}-${index}`}><span>{file.name}</span><span>{formatBytes(file.size)}</span></li>)}</ul> : null}
      {status ? <p className="small muted" role="status">{status}</p> : null}
      {error ? <div className="notice notice-error" role="alert">{error}</div> : null}
      {notice ? <div className="notice notice-success" role="status">{notice}</div> : null}
      <div className="form-actions">
        <button className="button button-primary" type="button" onClick={extract} disabled={!files.length || busy}>{busy ? 'Extracting locally…' : 'Extract text locally'}</button>
        <button className="button button-secondary" type="button" onClick={clear} disabled={busy || (!files.length && !results.length)}>Clear</button>
      </div>
      {results.length ? <div className="extracted-review">
        <h3>Review extracted text</h3>
        <p className="small muted">Labeled fields have been auto-filled in the form below. Nothing is approved for export until you review the form and choose the approval button below.</p>
        {results.map((result, index) => <details key={`${result.name}-${index}`} className="extracted-document"><summary>{result.name} · {result.method}</summary><pre>{result.text}</pre></details>)}
        {entries.length ? <>
          <h3>Auto-filled fields — review required</h3>
          <p className="small muted">Check every value in the form below. Degrees, dates, and study duration are never AI-suggested.</p>
          <div className="extracted-fields">{entries.map(([field, value]) => <div className="extracted-field" key={field}><strong>{fieldLabels[field]}</strong><span>{value}</span></div>)}</div>
          <div className="form-actions"><button className="button button-primary" type="button" onClick={approve} disabled={approved}>{approved ? 'Import approved' : 'Approve extracted fields & continue'}</button></div>
        </> : <div className="notice">No labeled profile fields were found. Review the extracted text above and enter the details manually.</div>}
      </div> : null}
    </section>
  );
}
