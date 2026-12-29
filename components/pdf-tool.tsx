'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ConversionNav } from '@/components/conversion-nav';
import { PdfPreview } from '@/components/pdf-preview';
import { downloadBlob, formatBytes } from '@/lib/image';
import { fileNameWithoutExtension } from '@/lib/format';
import { extractPdfPages, imagesToPdf, imagesToPdfZip, mergePdfs, rewritePdf } from '@/lib/pdf';

export type PdfToolMode = 'images' | 'merge' | 'split' | 'compress';

const copy: Record<PdfToolMode, { title: string; button: string; accept: string; multiple: boolean }> = {
  images: { title: 'Create a PDF from images', button: 'Create PDF', accept: 'image/*', multiple: true },
  merge: { title: 'Merge PDF files', button: 'Merge PDFs', accept: 'application/pdf,.pdf', multiple: true },
  split: { title: 'Extract PDF pages', button: 'Extract pages', accept: 'application/pdf,.pdf', multiple: false },
  compress: { title: 'Rewrite a PDF', button: 'Rewrite PDF', accept: 'application/pdf,.pdf', multiple: false },
};

export function PdfTool({ mode }: { mode: PdfToolMode }) {
  const [files, setFiles] = useState<File[]>([]);
  const [pageRange, setPageRange] = useState('');
  const [result, setResult] = useState<Blob | null>(null);
  const [previewBlob, setPreviewBlob] = useState<Blob | null>(null);
  const [resultIsZip, setResultIsZip] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const options = copy[mode];
  const multipleImages = mode === 'images' && files.length > 1;

  function chooseFiles(selected: FileList | null) {
    const next = selected ? Array.from(selected) : [];
    setFiles(options.multiple ? next : next.slice(0, 1));
    setResult(null);
    setPreviewBlob(null);
    setResultIsZip(false);
    setError('');
  }

  async function process() {
    if (!files.length) return;
    setBusy(true);
    setError('');
    setResult(null);
    setPreviewBlob(null);
    try {
      let blob: Blob;
      let preview: Blob;
      let zip = false;
      if (mode === 'images') {
        const pdf = await imagesToPdf(files);
        preview = pdf;
        zip = files.length > 1;
        blob = zip ? await imagesToPdfZip(files, pdf) : pdf;
      } else if (mode === 'merge') {
        blob = await mergePdfs(files);
        preview = blob;
      } else if (mode === 'split') {
        blob = await extractPdfPages(files[0], pageRange);
        preview = blob;
      } else {
        blob = await rewritePdf(files[0]);
        preview = blob;
      }
      setPreviewBlob(preview);
      setResult(blob);
      setResultIsZip(zip);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The PDF could not be processed. Check that it is a valid, unencrypted PDF.');
    } finally {
      setBusy(false);
    }
  }

  function save() {
    if (!result || files[0] === undefined) return;
    if (resultIsZip) {
      downloadBlob(result, `${fileNameWithoutExtension(files[0].name) || 'applykit-images'}-images.zip`);
      return;
    }
    const suffix = mode === 'images' ? 'images' : mode === 'merge' ? 'merged' : mode === 'split' ? 'extracted' : 'rewritten';
    downloadBlob(result, `${fileNameWithoutExtension(files[0].name)}-${suffix}.pdf`);
  }

  const sourcePreview = mode === 'merge' && files[0] && !previewBlob ? files[0] : null;

  return (
    <div>
      <ConversionNav active={mode === 'images' ? '/image-to-pdf' : undefined} />
      <nav className="tool-tabs" aria-label="More PDF tools"><Link className={mode === 'merge' ? 'active' : ''} href="/pdf/merge">Merge</Link><Link className={mode === 'split' ? 'active' : ''} href="/pdf/split">Split</Link><Link className={mode === 'compress' ? 'active' : ''} href="/pdf/compress">Rewrite</Link><Link href="/pdf/text">Text</Link><Link href="/pdf/rotate">Rotate</Link><Link href="/pdf/organize">Rearrange / reorder</Link><Link href="/pdf/watermark">Watermark</Link><Link href="/pdf/page-numbers">Page numbers</Link><Link href="/pdf/redact">Redact</Link><Link href="/pdf/ocr">OCR</Link><Link href="/pdf/protect">Protect</Link><Link href="/pdf/sign">Sign</Link></nav>
      <div className="grid-2">
        <section className="card">
          <h2>{options.title}</h2>
          <p className="small">PDF processing happens in this browser. ApplyKit does not upload your files for processing.</p>
          <label className="upload-zone">
            <strong>{files.length ? `${files.length} file${files.length === 1 ? '' : 's'} selected` : `Choose ${options.multiple ? 'files' : 'a file'}`}</strong>
            <span>{mode === 'images' ? 'JPG, PNG, WebP, or another browser-supported image' : 'PDF files; encrypted PDFs are not supported'}</span>
            <input type="file" accept={options.accept} multiple={options.multiple} onChange={(event) => chooseFiles(event.target.files)} />
          </label>
          {mode === 'images' ? <div className="notice"><strong>{multipleImages ? 'Multiple images selected' : 'Single image selected'}</strong><p className="small">{multipleImages ? 'The download is a ZIP containing one combined PDF with every selected image as a page.' : 'One image downloads directly as a PDF. A ZIP is used only for multiple images.'}</p></div> : null}
          {files.length ? <ul className="file-list">{files.map((file, index) => <li key={`${file.name}-${index}`}><span>{file.name}</span><span>{formatBytes(file.size)}</span></li>)}</ul> : null}
          {mode === 'split' ? <div className="field"><label htmlFor="page-range">Pages to keep</label><input id="page-range" value={pageRange} onChange={(event) => setPageRange(event.target.value)} placeholder="Example: 1-3, 5" /><small>Enter page numbers or ranges separated by commas. Page numbers start at 1.</small></div> : null}
          {mode === 'compress' ? <div className="notice">This rewrites the PDF with object streams to remove redundant structure. The result may be smaller or larger; it is not a guarantee of compression.</div> : null}
          {error ? <div className="notice notice-error" role="alert">{error}</div> : null}
          <div className="form-actions">
            <button className="button button-primary" type="button" onClick={process} disabled={!files.length || busy || (mode === 'split' && !pageRange.trim())}>{busy ? 'Processing…' : mode === 'images' && multipleImages ? 'Create combined PDF ZIP' : options.button}</button>
            <button className="button button-secondary" type="button" onClick={save} disabled={!result}>Download {resultIsZip ? 'ZIP' : 'PDF'}</button>
          </div>
        </section>
        <section className="card">
          <h2>Output &amp; preview</h2>
          {result ? <div className="notice notice-success"><strong>{resultIsZip ? 'Your combined PDF ZIP is ready' : 'Your PDF is ready'}</strong><div className="output-meta"><span>{formatBytes(result.size)}</span><span>{resultIsZip ? 'application/zip' : 'application/pdf'}</span></div><p className="small">Review the rendered pages before sharing.</p></div> : <p className="small muted">The processed file summary and rendered preview will appear here.</p>}
          <PdfPreview blob={previewBlob ?? sourcePreview} label={mode === 'merge' ? 'Merged PDF' : 'PDF'} />
          <div className="divider" />
          <h3>Privacy check</h3>
          <p className="small">No source image, PDF, or document content is sent to ApplyKit, Supabase, or a processing API by these tools.</p>
        </section>
      </div>
    </div>
  );
}
