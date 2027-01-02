'use client';

import { useRef, useState } from 'react';
import { Icon } from '@/components/icons';
import { formatBytes } from '@/lib/image';
import { extractDocumentLocally, extractJobPostingCandidates, type JobPostingCandidates } from '@/lib/document-upload';

/**
 * Optional job-posting input for the cover letter maker. Paste or upload the
 * advert; labeled lines (Job title:, Company:) fill the target fields
 * deterministically. Posting text stays browser-local and is never added to
 * AI context, mirroring the resume-import policy.
 */
export function JobPostingPanel({ onDetected }: { onDetected: (candidates: JobPostingCandidates) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [posting, setPosting] = useState('');
  const [fileName, setFileName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [expanded, setExpanded] = useState(false);

  function update(text: string) {
    setPosting(text);
    setNotice('');
    setError('');
  }

  async function chooseFile(file: File | undefined) {
    setError(''); setNotice('');
    if (!file) return;
    const supported = file.type.startsWith('text/') || file.type === 'application/pdf'
      || file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      || /\.(pdf|docx|txt|md)$/i.test(file.name);
    if (!supported) { setError('Choose a PDF, DOCX, or TXT job posting.'); return; }
    if (file.size > 5 * 1024 * 1024) { setError('Keep the posting below 5 MB for local processing.'); return; }
    setBusy(true);
    try {
      const extracted = await extractDocumentLocally(file);
      setPosting(extracted.text);
      setFileName(file.name);
      setNotice(`${file.name} (${formatBytes(file.size)}) read locally. Review the text, then detect the target fields.`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The posting could not be read.');
    } finally {
      setBusy(false);
    }
  }

  function detect() {
    if (!posting.trim()) { setError('Paste or upload the posting first.'); return; }
    const candidates = extractJobPostingCandidates(posting);
    if (!candidates.jobTitle && !candidates.company) {
      setError('No labeled “Job title” or “Company” lines were found. Enter them manually — the posting stays below as reference.');
      return;
    }
    onDetected(candidates);
    setError('');
    setNotice('Detected fields were filled into the form. Review them before downloading.');
  }

  return <section className="card job-posting-panel">
    <div className="card-heading-row">
      <div><span className="eyebrow">TARGET ROLE (OPTIONAL)</span><h2>Job posting</h2></div>
      <Icon name="document" className="card-heading-icon" />
    </div>
    <p className="small">Paste or upload the job advert (PDF, DOCX, or TXT). Labeled lines fill Job title and Company; the text stays in this browser and is <strong>never sent to an AI provider</strong>.</p>
    <textarea
      aria-label="Job posting text"
      rows={5}
      value={posting}
      placeholder={'Paste the advert here, e.g.\nJob title: Retail associate\nCompany: Example Market\n…'}
      onChange={(event) => update(event.target.value)}
    />
    <label className="upload-zone upload-zone-compact">
      <strong>{fileName || busy ? (busy ? 'Reading locally…' : fileName) : 'Upload the posting (optional)'}</strong>
      <span>PDF, DOCX, or TXT · up to 5 MB · read locally</span>
      <input ref={inputRef} type="file" accept=".pdf,.docx,.txt,.md" onChange={(event) => void chooseFile(event.target.files?.[0])} />
    </label>
    {error ? <div className="notice notice-error" role="alert">{error}</div> : null}
    {notice ? <div className="notice notice-success" role="status">{notice}</div> : null}
    {posting.trim() ? <div className="form-actions">
      <button className="button button-secondary" type="button" onClick={detect}>Detect job title &amp; company</button>
      <button className="button button-secondary" type="button" onClick={() => setExpanded((value) => !value)}>{expanded ? 'Hide posting text' : 'Review posting text'}</button>
      <button className="button button-secondary" type="button" onClick={() => { setPosting(''); setFileName(''); setNotice(''); setError(''); if (inputRef.current) inputRef.current.value = ''; }}>Clear</button>
    </div> : null}
    {expanded && posting.trim() ? <pre className="extracted-posting">{posting}</pre> : null}
  </section>;
}
