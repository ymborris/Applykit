'use client';

import Link from 'next/link';
import { useState } from 'react';
import { PaidExportButton } from '@/components/paid-export-button';
import { createEditedTextPdf, inspectTextPdf, PDF_TEXT_EDITOR_MAX_PAGES } from '@/lib/pdf-text-editor';

type Inspection = Awaited<ReturnType<typeof inspectTextPdf>>;

export function PdfTextEditorTool() {
  const [file, setFile] = useState<File | null>(null);
  const [inspection, setInspection] = useState<Inspection | null>(null);
  const [pages, setPages] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function chooseFile(selected: File | undefined) {
    setError(''); setInspection(null); setPages([]); setFile(selected ?? null);
    if (!selected) return;
    if (selected.type !== 'application/pdf' && !selected.name.toLowerCase().endsWith('.pdf')) {
      setFile(null); setError('Choose a PDF file.'); return;
    }
    setBusy(true);
    try {
      const result = await inspectTextPdf(selected);
      setInspection(result);
      setPages(result.pages.map((page) => page.text));
      if (!result.textBased) setError('This PDF appears to be image-only. No charge was made. Use OCR first, then edit the extracted text.');
    } catch (caught) {
      setFile(null);
      setError(caught instanceof Error ? caught.message : 'This PDF could not be inspected.');
    } finally { setBusy(false); }
  }

  const canEdit = Boolean(file && inspection?.textBased && pages.length);

  return <div>
    <div className="notice notice-primary"><strong>Text-based PDFs only</strong><p className="small">Upload a PDF with selectable text. Image-only PDFs are blocked without charge and should use <Link href="/pdf/ocr">OCR</Link>. Full edited download costs 1 credit per document up to {PDF_TEXT_EDITOR_MAX_PAGES} pages.</p></div>
    <section className="card" style={{ marginTop: 18 }}>
      <h2>Edit PDF text</h2>
      <p className="small muted">The editable preview is free. Layout is best-effort: complex multi-column layouts and tables may shift, and fonts may be approximated. Original graphics are not guaranteed to be preserved.</p>
      <label className="upload-zone"><strong>{file ? file.name : 'Choose a text-based PDF'}</strong><span>Up to {PDF_TEXT_EDITOR_MAX_PAGES} pages · processed locally in your browser</span><input type="file" accept="application/pdf,.pdf" onChange={(event) => { void chooseFile(event.target.files?.[0]); }} /></label>
      {busy ? <div className="notice" style={{ marginTop: 16 }}>Inspecting selectable text…</div> : null}
      {error ? <div className="notice notice-warning" role="alert" style={{ marginTop: 16 }}>{error}{inspection && !inspection.textBased ? <p className="small"><Link href="/pdf/ocr">Continue to OCR</Link></p> : null}</div> : null}
      {canEdit ? <div style={{ marginTop: 20 }}>
        <div className="notice notice-success"><strong>Text preview ready — free</strong><p className="small">{pages.length} page{pages.length === 1 ? '' : 's'} inspected. Edit any page below; nothing is charged until you confirm the download.</p></div>
        {pages.map((text, index) => <div className="field" key={index} style={{ marginTop: 16 }}><label htmlFor={`edited-pdf-page-${index + 1}`}>Page {index + 1}</label><textarea id={`edited-pdf-page-${index + 1}`} rows={10} value={text} onChange={(event) => setPages((current) => current.map((page, pageIndex) => pageIndex === index ? event.target.value : page))} /></div>)}
        <PaidExportButton
          tool="pdf-edit"
          pageCount={pages.length}
          confirmBeforeCharge
          revision={JSON.stringify([file?.name, file?.size, pages])}
          label={`Download edited PDF — 1 credit (${pages.length} page${pages.length === 1 ? '' : 's'})`}
          busyLabel="Authorizing edited PDF…"
          documentName="edited text-based PDF"
          getOutput={async () => ({ blob: await createEditedTextPdf(file!, pages), filename: 'applykit-edited.pdf' })}
        />
      </div> : null}
    </section>
  </div>;
}
