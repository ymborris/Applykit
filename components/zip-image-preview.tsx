'use client';

import { useEffect, useState } from 'react';
import JSZip from 'jszip';

type PreviewImage = { name: string; url: string };

/** Render page images or DOCX media from a local ZIP without uploading it. */
export function ZipImagePreview({ blob, label = 'Converted images' }: { blob: Blob | null; label?: string }) {
  const [images, setImages] = useState<PreviewImage[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const urls: string[] = [];
    setImages([]); setError('');
    if (!blob) { setBusy(false); return () => { active = false; }; }
    setBusy(true);
    void JSZip.loadAsync(blob).then(async (zip) => {
      const entries = Object.values(zip.files).filter((entry) => !entry.dir && /\.(png|jpe?g|webp|gif)$/i.test(entry.name));
      const next: PreviewImage[] = [];
      for (const entry of entries.slice(0, 12)) {
        const imageBlob = await entry.async('blob');
        if (!active) return;
        const url = URL.createObjectURL(imageBlob);
        urls.push(url);
        next.push({ name: entry.name, url });
      }
      if (active) setImages(next);
    }).catch(() => {
      if (active) setError('The ZIP preview could not be read. Download it to review the files.');
    }).finally(() => {
      if (active) setBusy(false);
    });
    return () => { active = false; urls.forEach((url) => URL.revokeObjectURL(url)); };
  }, [blob]);

  if (!blob) return null;
  return <div className="zip-image-preview" aria-live="polite">
    {busy ? <p className="small muted" role="status">Reading image preview…</p> : null}
    {error ? <div className="notice notice-error" role="alert">{error}</div> : null}
    {!busy && !error && !images.length ? <p className="small muted">No image files were found in this output.</p> : null}
    <div className="pdf-page-previews">{images.map((image, index) => <figure className="pdf-page-preview" key={`${image.name}-${index}`}><img src={image.url} alt={`${label} ${index + 1}`} /><figcaption>{image.name.split('/').pop()}</figcaption></figure>)}</div>
  </div>;
}
