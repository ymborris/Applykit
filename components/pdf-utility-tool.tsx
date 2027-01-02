'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ConversionNav } from '@/components/conversion-nav';
import { PdfPreview } from '@/components/pdf-preview';
import { ZipImagePreview } from '@/components/zip-image-preview';
import { downloadBlob, formatBytes } from '@/lib/image';
import { extractPdfText, pdfToImages } from '@/lib/pdf-processor';
import { pdfToWord } from '@/lib/pdf-word';

export type PdfUtilityMode = 'text' | 'word' | 'images';

const copy = {
  text: { title: 'Extract PDF text', button: 'Extract text', extension: 'txt', type: 'text/plain' },
  word: { title: 'Convert PDF to Word', button: 'Create Word document', extension: 'docx', type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
  images: { title: 'Export PDF pages as images', button: 'Create page-image ZIP', extension: 'zip', type: 'application/zip' },
} as const;

export function PdfUtilityTool({ mode }: { mode: PdfUtilityMode }) {
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<Blob | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const options = copy[mode];

  function chooseFile(selected: File | undefined) {
    setError(''); setResult(null); setText('');
    if (!selected) return;
    if (selected.type !== 'application/pdf' && !selected.name.toLowerCase().endsWith('.pdf')) {
      setFile(null);
      setError('Choose a PDF file.');
      return;
    }
    if (selected.size > 25 * 1024 * 1024) {
      setFile(null);
      setError('Choose a PDF smaller than 25 MB for browser processing.');
      return;
    }
    setFile(selected);
  }

  async function process() {
    if (!file) return;
    setBusy(true); setError(''); setResult(null); setText('');
    try {
      if (mode === 'text') {
        const extracted = await extractPdfText(file);
        if (!extracted.replace(/Page \d+|\s/g, '').trim()) throw new Error('No selectable text was found. This PDF may be scanned; use OCR instead.');
        setText(extracted);
        setResult(new Blob([extracted], { type: 'text/plain' }));
      } else if (mode === 'word') {
        const extracted = await extractPdfText(file);
        setText(extracted);
        setResult(await pdfToWord(file, extracted));
      } else {
        setResult(await pdfToImages(file));
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The PDF could not be processed. Check that it is valid and not encrypted.');
    } finally {
      setBusy(false);
    }
  }

  function save() {
    if (!result || !file) return;
    const base = file.name.replace(/\.pdf$/i, '') || 'document';
    downloadBlob(result, `${base}.${options.extension}`);
  }

  return (
    <div>
      <ConversionNav active={mode === 'word' ? '/pdf/word' : mode === 'images' ? '/pdf/images' : undefined} />
      <nav className="tool-tabs" aria-label="More PDF tools">
        <Link className={mode === 'text' ? 'active' : ''} href="/pdf/text">Text</Link>
        <Link href="/pdf/ocr">OCR</Link>
        <Link href="/pdf/merge">Merge</Link><Link href="/pdf/split">Split</Link><Link href="/pdf/compress">Rewrite</Link><Link href="/pdf/rotate">Rotate</Link><Link href="/pdf/organize">Rearrange / reorder</Link><Link href="/pdf/watermark">Watermark</Link><Link href="/pdf/page-numbers">Page numbers</Link><Link href="/pdf/redact">Redact</Link><Link href="/pdf/protect">Protect</Link><Link href="/pdf/sign">Sign</Link>
      </nav>
      <div className="grid-2">
        <section className="card">
          <h2>{options.title}</h2>
          <p className="small">Processing stays in your browser. Source PDFs are not uploaded to ApplyKit or a processing API.</p>
          <label className="upload-zone"><strong>{file ? file.name : 'Choose a PDF'}</strong><span>PDF files up to 25 MB; encrypted PDFs are not supported</span><input type="file" accept="application/pdf,.pdf" onChange={(event) => chooseFile(event.target.files?.[0])} /></label>
          {file ? <p className="small muted">{formatBytes(file.size)}</p> : null}
          {mode === 'word' ? <div className="notice">Word export preserves selectable text in a simple editable layout. It does not preserve complex page formatting; scanned PDFs need OCR first.</div> : null}
          {mode === 'images' ? <div className="notice">Each PDF page is rendered locally as a PNG and packaged into a ZIP.</div> : null}
          {error ? <div className="notice notice-error" role="alert">{error}</div> : null}
          <div className="form-actions"><button className="button button-primary" type="button" onClick={process} disabled={!file || busy}>{busy ? 'Processing…' : options.button}</button><button className="button button-secondary" type="button" onClick={save} disabled={!result}>Download {options.extension.toUpperCase()}</button></div>
        </section>
        <section className="card">
          <h2>Output</h2>
          {result ? <div className="notice notice-success"><strong>Ready to download</strong><p className="small">{formatBytes(result.size)} · {result.type || options.type}</p></div> : <p className="small muted">Your processed output will appear here.</p>}
          <PdfPreview blob={file} label={mode === 'word' ? 'Source PDF and Word text preview' : 'Source PDF'} />
          {mode === 'images' ? <ZipImagePreview blob={result} label="Exported PDF page" /> : null}
          {text ? <div className="document-preview" style={{ maxHeight: 420, overflow: 'auto', whiteSpace: 'pre-wrap' }}>{text}</div> : null}
          <div className="divider" /><p className="small muted">Review extracted text and page images before using them. OCR may be needed for scanned documents.</p>
        </section>
      </div>
    </div>
  );
}
