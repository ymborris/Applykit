'use client';

import { useEffect, useState } from 'react';
import { renderPdfPages, type RenderedPdfPage } from '@/lib/pdf-processor';

export type PdfPreviewPage = RenderedPdfPage & { url: string };

export function usePdfPreviewPages(blob: Blob | null, pageLimit = 12) {
  const [pages, setPages] = useState<PdfPreviewPage[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let active = true;
    const urls: string[] = [];
    setPages([]);
    setError('');
    if (!blob) { setBusy(false); return () => { active = false; }; }
    setBusy(true);
    void renderPdfPages(blob, { renderScale: 1, pageLimit }).then((rendered) => {
      if (!active) return;
      const next = rendered.map((page) => {
        const url = URL.createObjectURL(page.blob);
        urls.push(url);
        return { ...page, url };
      });
      setPages(next);
    }).catch((caught) => {
      if (active) setError(caught instanceof Error ? caught.message : 'The PDF preview could not be rendered.');
    }).finally(() => {
      if (active) setBusy(false);
    });
    return () => {
      active = false;
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [blob, pageLimit, revision]);

  return { pages, busy, error, retry: () => setRevision((value) => value + 1) };
}

export function PdfPreview({ blob, pageLimit = 12, label = 'PDF page preview' }: {
  blob: Blob | null;
  pageLimit?: number;
  label?: string;
}) {
  const preview = usePdfPreviewPages(blob, pageLimit);
  if (!blob) return <div className="preview-wrap"><div className="preview-placeholder">Your rendered PDF preview will appear here.</div></div>;
  return <div className="pdf-page-previews" aria-live="polite">
    {preview.busy ? <p className="small muted" role="status">Rendering preview…</p> : null}
    {preview.error ? <div className="notice notice-error" role="alert">{preview.error} <button type="button" className="button button-secondary" onClick={preview.retry}>Retry preview</button></div> : null}
    {!preview.busy && !preview.error && !preview.pages.length ? <p className="small muted">No pages are available to preview.</p> : null}
    {preview.pages.map((page, index) => <figure className="pdf-page-preview" key={`${page.name}-${index}`}>
      <img src={page.url} alt={`${label}, page ${index + 1}`} />
      <figcaption>Page {index + 1}</figcaption>
    </figure>)}
  </div>;
}

export function PdfPageGallery({ pages, label = 'PDF page' }: { pages: PdfPreviewPage[]; label?: string }) {
  return <div className="pdf-page-previews">{pages.map((page, index) => <figure className="pdf-page-preview" key={`${page.name}-${index}`}>
    <img src={page.url} alt={`${label}, page ${index + 1}`} />
    <figcaption>Page {index + 1}</figcaption>
  </figure>)}</div>;
}
