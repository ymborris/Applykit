'use client';

import { useRef, useState } from 'react';
import { extractDocumentLocally } from '@/lib/document-upload';
import { formatBytes } from '@/lib/image';

/**
 * Reusable browser-local document upload for Students Hub text tools. TXT,
 * Markdown, DOCX, PDF, and images (local OCR) are read entirely in this
 * browser; the extracted text lands in the tool's own textarea. Contents are
 * never sent to an AI provider.
 */
export function StudentsUploadPanel({ onText, label = 'Upload a document instead', hint = 'PDF, DOCX, TXT, MD, or image · up to 10 MB · read locally' }: {
  onText: (text: string, meta: { name: string; method: string }) => void;
  label?: string;
  hint?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  async function chooseFile(file: File | undefined) {
    setError(''); setNotice('');
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) { setError('Keep the file below 10 MB for local processing.'); return; }
    setBusy(true);
    try {
      const extracted = await extractDocumentLocally(file);
      onText(extracted.text, { name: extracted.name, method: extracted.method });
      setNotice(`${file.name} (${formatBytes(file.size)}) read locally via ${extracted.method}. Review the text below before running the tool.`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The document could not be read.');
    } finally {
      setBusy(false);
    }
  }

  return <div className="students-upload">
    <label className="upload-zone upload-zone-compact">
      <strong>{busy ? 'Reading locally…' : label}</strong>
      <span>{hint}</span>
      <input ref={inputRef} type="file" accept=".pdf,.docx,.txt,.md,.markdown,.png,.jpg,.jpeg,.webp,.gif,.bmp,.avif" onChange={(event) => void chooseFile(event.target.files?.[0])} />
    </label>
    {error ? <div className="notice notice-error" role="alert">{error}</div> : null}
    {notice ? <div className="notice notice-success" role="status">{notice}</div> : null}
  </div>;
}
