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
    || /\.(pdf|docx|png|jpe?g|webp|gif|bmp|avif)$/i.test(name);
}

export function DocumentUploadPanel({ onApply }: { onApply: (fields: Partial<Profile>) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [results, setResults] = useState<ExtractedDocument[]>([]);
  const [selected, setSelected] = useState<ExtractableProfileField[]>([]);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [dragging, setDragging] = useState(false);

  function chooseFiles(selectedFiles: FileList | File[] | null) {
    const next = selectedFiles ? Array.from(selectedFiles) : [];
    setError(''); setNotice(''); setResults([]); setSelected([]);
    if (!next.length) { setFiles([]); return; }
    if (next.length > 5) { setError('Choose up to five documents at a time.'); setFiles([]); return; }
    if (next.some((file) => !supported(file))) { setError('Choose PDF, DOCX, or image documents.'); setFiles([]); return; }
    if (next.some((file) => file.size > 10 * 1024 * 1024)) { setError('Keep each document below 10 MB for local processing.'); setFiles([]); return; }
    setFiles(next);
  }

  async function extract() {
    if (!files.length || busy) return;
    setBusy(true); setError(''); setNotice(''); setResults([]); setSelected([]);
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
      if (extracted.length) setNotice('Extraction complete locally. Review the text and choose any fields to apply.');
      else if (!error) setError('No readable text was found in the selected documents.');
    } finally {
      setBusy(false); setStatus('');
    }
  }

  const merged = results.reduce<Partial<Profile>>((current, result) => ({ ...current, ...result.candidates }), {});
  const entries = Object.entries(merged) as Array<[ExtractableProfileField, string]>;

  function toggle(field: ExtractableProfileField) {
    setSelected((current) => current.includes(field) ? current.filter((item) => item !== field) : [...current, field]);
  }

  function apply() {
    const fields: Partial<Profile> = {};
    for (const field of selected) {
      const value = merged[field];
      if (typeof value === 'string') fields[field] = value;
    }
    if (!Object.keys(fields).length) return;
    onApply(fields);
    setNotice('Reviewed fields were added to the CV profile. Check them before saving or downloading.');
    setSelected([]);
  }

  function clear() {
    setFiles([]); setResults([]); setSelected([]); setError(''); setNotice(''); setStatus('');
    if (inputRef.current) inputRef.current.value = '';
  }

  return (
    <section className="card document-upload-panel">
      <div className="card-heading-row">
        <div><span className="eyebrow">LOCAL DOCUMENT IMPORT</span><h2>Upload documents to review</h2></div>
        <Icon name="upload" className="card-heading-icon" />
      </div>
      <p className="small">Upload an ID, education record, CV, or other document. Text is extracted in this browser using PDF text, DOCX parsing, or local OCR. <strong>Document contents are never sent to an AI provider.</strong></p>
      <label
        className={`upload-zone ${dragging ? 'upload-zone-active' : ''}`}
        onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => { event.preventDefault(); setDragging(false); chooseFiles(event.dataTransfer.files); }}
      >
        <Icon name="document" />
        <strong>{files.length ? `${files.length} document${files.length === 1 ? '' : 's'} selected` : 'Choose or drop documents'}</strong>
        <span>PDF, DOCX, JPG, PNG, WebP, or another supported image · up to 5 files, 10 MB each</span>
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
        <p className="small muted">Nothing has been added to your profile yet. OCR and document parsing can make mistakes.</p>
        {results.map((result, index) => <details key={`${result.name}-${index}`} className="extracted-document"><summary>{result.name} · {result.method}</summary><pre>{result.text}</pre></details>)}
        {entries.length ? <>
          <h3>Fields found in labeled text</h3>
          <p className="small muted">Select only the fields you want to copy into the CV. Degrees, dates, and study duration are never AI-suggested.</p>
          <div className="extracted-fields">{entries.map(([field, value]) => <label className="checkbox-row extracted-field" key={field}><input type="checkbox" checked={selected.includes(field)} onChange={() => toggle(field)} /><span><strong>{fieldLabels[field]}</strong><span>{value}</span></span></label>)}</div>
          <div className="form-actions"><button className="button button-primary" type="button" onClick={apply} disabled={!selected.length}>Apply reviewed fields</button></div>
        </> : <div className="notice">No labeled profile fields were found. Review the extracted text above and enter the details manually.</div>}
      </div> : null}
    </section>
  );
}
