'use client';

import { useEffect, useState } from 'react';
import { cropVisualRegion, type VisualPageAnalysis } from '@/lib/visual-migration';
import type { VisualRegion } from '@/lib/ocr-layout';

type PreviewImage = { id: string; url: string; label: string };

/** Free, local review of explicitly selected crops; no ZIP or upload is created. */
export function VisualRegionPreviews({ pages, regions, limit = 12 }: { pages: VisualPageAnalysis[]; regions: VisualRegion[]; limit?: number }) {
  const [images, setImages] = useState<PreviewImage[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const urls: string[] = [];
    setImages([]);
    setError('');
    const selected = regions.filter((region) => region.included && !region.duplicateOf).slice(0, limit);
    if (!selected.length) return () => { active = false; };
    void (async () => {
      const next: PreviewImage[] = [];
      for (const region of selected) {
        const page = pages.find((candidate) => candidate.pageNumber === region.pageNumber);
        if (!page) throw new Error(`Page ${region.pageNumber} visual analysis is not available.`);
        const blob = await cropVisualRegion(page, region);
        if (!active) return;
        const url = URL.createObjectURL(blob);
        urls.push(url);
        next.push({ id: region.id, url, label: `Page ${region.pageNumber} · ${region.kind}` });
      }
      if (active) setImages(next);
    })().catch((caught) => {
      if (active) setError(caught instanceof Error ? caught.message : 'The selected visual crops could not be previewed.');
    });
    return () => {
      active = false;
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [pages, regions, limit]);

  if (!regions.some((region) => region.included && !region.duplicateOf)) return null;
  return <div className="visual-region-previews" aria-live="polite">
    <p className="small muted">Free local previews of selected crops. They are not a standalone download.</p>
    {error ? <div className="notice notice-error" role="alert">{error}</div> : null}
    <div className="pdf-page-previews">{images.map((image) => <figure className="pdf-page-preview" key={image.id}><img src={image.url} alt={image.label} /><figcaption>{image.label}</figcaption></figure>)}</div>
  </div>;
}
