'use client';

import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { WORLD_COUNTRIES } from '@/lib/countries';
import {
  categoriesForCountry,
  launchEnabledPhotoSpecs,
  photoSpecToolCropNotice,
  photoSpecToolMillimetres,
  photoSpecToolPreset,
  PHOTO_DISCLAIMER,
  type LaunchEnabledPhotoSpec,
} from '@/lib/photo-specs';
import { formatBytes } from '@/lib/image';
import { PaidExportButton } from '@/components/paid-export-button';
import { createPassportDownloadPack } from '@/lib/passport-pack';
import {
  processPhotoForSpec,
  type PhotoCropFraction,
  type PhotoProcessResult,
} from '@/lib/photo-crop';
import { PhotoSpecDetails } from '@/components/photo-spec-details';

type SourceDimensions = { width: number; height: number };
type CropDrag = {
  kind: 'move' | 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
  startX: number;
  startY: number;
  orig: PhotoCropFraction;
};

/** Pixel size of the smallest usable highlight box. */
const MIN_BOX_PX = 24;
const TOOL_DPI = 300;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function clampBox(crop: PhotoCropFraction, source: SourceDimensions): PhotoCropFraction {
  const minWidth = MIN_BOX_PX / source.width;
  const minHeight = MIN_BOX_PX / source.height;
  const width = clamp(crop.width, minWidth, 1);
  const height = clamp(crop.height, minHeight, 1);
  return {
    x: clamp(crop.x, 0, 1 - width),
    y: clamp(crop.y, 0, 1 - height),
    width,
    height,
  };
}

export function PassportMaker() {
  const searchParams = useSearchParams();
  const [countryCode, setCountryCode] = useState('');
  const [specSlug, setSpecSlug] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [result, setResult] = useState<PhotoProcessResult | null>(null);
  const [resultUrl, setResultUrl] = useState('');
  const [crop, setCrop] = useState<PhotoCropFraction>({ x: 0.1, y: 0.1, width: 0.8, height: 0.8 });
  const [aspectLock, setAspectLock] = useState(true);
  const [outputWidth, setOutputWidth] = useState('');
  const [outputHeight, setOutputHeight] = useState('');
  const [sourceDims, setSourceDims] = useState<SourceDimensions | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const cropDrag = useRef<CropDrag | null>(null);
  const previewRef = useRef<HTMLDivElement | null>(null);
  const categories = useMemo(() => countryCode ? categoriesForCountry(countryCode) : [], [countryCode]);
  const selectedSpec: LaunchEnabledPhotoSpec | undefined = categories.find((spec) => spec.slug === specSlug);
  const country = WORLD_COUNTRIES.find((item) => item.code === countryCode);
  const editable = Boolean(file && selectedSpec);
  const exactOutput = Boolean(selectedSpec?.digitalExactWidthPx && selectedSpec?.digitalExactHeightPx);
  const preset = useMemo(() => {
    if (!selectedSpec) return null;
    try { return photoSpecToolPreset(selectedSpec); } catch { return null; }
  }, [selectedSpec]);
  const millimetres = useMemo(() => {
    if (!selectedSpec) return null;
    try { return photoSpecToolMillimetres(selectedSpec); } catch { return null; }
  }, [selectedSpec]);
  const officialNotes = useMemo(() => selectedSpec ? photoSpecToolCropNotice(selectedSpec) : [], [selectedSpec]);

  useEffect(() => {
    const slug = searchParams.get('spec');
    const spec = launchEnabledPhotoSpecs.find((item) => item.slug === slug);
    if (spec) {
      setCountryCode(spec.countryCode);
      setSpecSlug(spec.slug);
    }
  }, [searchParams]);

  useEffect(() => {
    if (!file) { setPreviewUrl(''); return; }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => {
    if (!result) { setResultUrl(''); return; }
    const url = URL.createObjectURL(result.blob);
    setResultUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [result]);

  useEffect(() => {
    if (!previewUrl) { setSourceDims(null); return; }
    const image = new Image();
    image.onload = () => setSourceDims({ width: image.naturalWidth, height: image.naturalHeight });
    image.src = previewUrl;
    return () => { image.onload = null; };
  }, [previewUrl]);

  useEffect(() => {
    setResult(null); setError(''); setNotice('');
    const width = selectedSpec?.digitalExactWidthPx ?? selectedSpec?.digitalMinWidthPx;
    const height = selectedSpec?.digitalExactHeightPx ?? selectedSpec?.digitalMinHeightPx;
    if (width && height) { setOutputWidth(String(width)); setOutputHeight(String(height)); }
    setCrop({ x: 0.1, y: 0.1, width: 0.8, height: 0.8 });
  }, [selectedSpec]);

  function chooseFile(selected: File | undefined) {
    setError(''); setNotice(''); setResult(null);
    if (!selected) return;
    if (!selected.type.startsWith('image/')) {
      setError('Choose an image file.');
      return;
    }
    setFile(selected);
    setCrop({ x: 0.1, y: 0.1, width: 0.8, height: 0.8 });
  }

  function changeCountry(value: string) {
    setCountryCode(value); setSpecSlug(''); setResult(null); setError(''); setNotice('');
  }

  function changeCategory(value: string) {
    setSpecSlug(value); setResult(null); setError(''); setNotice('');
  }

  function resetResult() {
    setResult(null); setError(''); setNotice('');
  }

  /** Fraction widths for one dimension, honouring the aspect lock inside the image bounds. */
  function applyBoxSize(widthFraction: number | null, heightFraction: number | null, locked: boolean) {
    if (!sourceDims) return;
    const aspect = preset?.aspect;
    setCrop((current) => {
      let width = widthFraction ?? current.width;
      let height = heightFraction ?? current.height;
      if (locked && aspect) {
        if (widthFraction !== null) height = clamp(width * sourceDims.width / aspect / sourceDims.height, MIN_BOX_PX / sourceDims.height, 1);
        else width = clamp(height * sourceDims.height * aspect / sourceDims.width, MIN_BOX_PX / sourceDims.width, 1);
      }
      const maxWidth = (1 - current.x) * sourceDims.width / sourceDims.width;
      const maxHeight = (1 - current.y) * sourceDims.height / sourceDims.height;
      if (width > maxWidth) {
        width = maxWidth;
        if (locked && aspect) height = clamp(width * sourceDims.width / aspect / sourceDims.height, MIN_BOX_PX / sourceDims.height, 1);
      }
      if (height > maxHeight) {
        height = maxHeight;
        if (locked && aspect) width = clamp(height * sourceDims.height * aspect / sourceDims.width, MIN_BOX_PX / sourceDims.width, 1);
      }
      return clampBox({ ...current, width, height }, sourceDims);
    });
    resetResult();
  }

  function updateCropPosition(key: 'x' | 'y', rawValue: string) {
    const value = Number(rawValue);
    if (!Number.isFinite(value)) return;
    setCrop((current) => clampBox({ ...current, [key]: value / 100 }, sourceDims ?? { width: 1000, height: 1000 }));
    resetResult();
  }

  function updateOutput(key: 'width' | 'height', value: string) {
    if (key === 'width') setOutputWidth(value); else setOutputHeight(value);
    resetResult();
  }

  async function process(automatic: boolean) {
    if (!file || !selectedSpec) return;
    setBusy(true); setError(''); setNotice(''); setResult(null);
    try {
      const output = exactOutput ? undefined : { width: Number(outputWidth), height: Number(outputHeight) };
      const processed = await processPhotoForSpec(file, selectedSpec, {
        automatic,
        crop: automatic ? undefined : crop,
        output,
      });
      setResult(processed);
      setCrop(processed.crop);
      setNotice(automatic
        ? 'Auto-crop filled the official target frame. Review the head and eye positions and adjust manually if needed.'
        : 'Manual crop applied locally. Review the result before downloading.');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The photo could not be processed.');
    } finally {
      setBusy(false);
    }
  }

  function pointerPosition(event: ReactPointerEvent<HTMLDivElement>) {
    return { x: event.clientX, y: event.clientY };
  }

  function startDrag(kind: CropDrag['kind']) {
    return (event: ReactPointerEvent<HTMLDivElement | HTMLSpanElement>) => {
      if (!editable || result || !sourceDims) return;
      event.preventDefault();
      event.stopPropagation();
      const point = pointerPosition(event as ReactPointerEvent<HTMLDivElement>);
      cropDrag.current = { kind, startX: point.x, startY: point.y, orig: { ...crop } };
      previewRef.current?.setPointerCapture(event.pointerId);
    };
  }

  function moveDrag(event: ReactPointerEvent<HTMLDivElement>) {
    const drag = cropDrag.current;
    if (!drag || !previewRef.current || !sourceDims) return;
    const rect = previewRef.current.getBoundingClientRect();
    const dx = (event.clientX - drag.startX) / Math.max(1, rect.width);
    const dy = (event.clientY - drag.startY) / Math.max(1, rect.height);
    const aspect = preset?.aspect;
    const locked = aspectLock && Boolean(aspect);
    const minW = MIN_BOX_PX / sourceDims.width;
    const minH = MIN_BOX_PX / sourceDims.height;
    const orig = drag.orig;

    if (drag.kind === 'move') {
      setCrop(clampBox({ ...orig, x: orig.x + dx, y: orig.y + dy }, sourceDims));
      resetResult();
      return;
    }

    let { x, y, width, height } = orig;
    const leftEdge = drag.kind.includes('w');
    const rightEdge = drag.kind.includes('e');
    const topEdge = drag.kind.includes('n');
    const bottomEdge = drag.kind.includes('s');
    if (leftEdge) { const nextX = clamp(orig.x + dx, 0, orig.x + orig.width - minW); width = orig.x + orig.width - nextX; x = nextX; }
    if (rightEdge) width = clamp(orig.width + dx, minW, 1 - orig.x);
    if (topEdge) { const nextY = clamp(orig.y + dy, 0, orig.y + orig.height - minH); height = orig.y + orig.height - nextY; y = nextY; }
    if (bottomEdge) height = clamp(orig.height + dy, minH, 1 - orig.y);

    if (locked && aspect) {
      // Aspect applies in source-pixel space, anchored at the untouched corner or edge.
      const widthPx = width * sourceDims.width;
      const heightPx = widthPx / aspect;
      height = heightPx / sourceDims.height;
      if (rightEdge && !leftEdge) width = clamp(width, minW, (1 - x) * sourceDims.width / sourceDims.width);
      if (leftEdge && !rightEdge) {
        const right = orig.x + orig.width;
        width = clamp(width, minW, right);
        x = right - width;
      }
      if (bottomEdge && !topEdge) height = clamp(height, minH, 1 - y);
      if (topEdge && !bottomEdge) {
        const bottom = orig.y + orig.height;
        height = clamp(height, minH, bottom);
        y = bottom - height;
      }
      // Re-fit the perpendicular dimension after the anchor clamps above.
      const fittedHeight = width * sourceDims.width / aspect / sourceDims.height;
      if (topEdge && !bottomEdge) y = orig.y + orig.height - Math.min(fittedHeight, orig.y + orig.height);
      height = Math.min(fittedHeight, 1 - y);
      if (height < minH) { height = minH; width = height * sourceDims.height * aspect / sourceDims.width; }
    }

    setCrop(clampBox({ x, y, width, height }, sourceDims));
    resetResult();
  }

  function endDrag(event: ReactPointerEvent<HTMLDivElement>) {
    if (!cropDrag.current) return;
    cropDrag.current = null;
    if (previewRef.current?.hasPointerCapture(event.pointerId)) previewRef.current.releasePointerCapture(event.pointerId);
  }

  const cropWidthPx = sourceDims ? Math.round(crop.width * sourceDims.width) : null;
  const cropHeightPx = sourceDims ? Math.round(crop.height * sourceDims.height) : null;
  const cropWidthMm = cropWidthPx !== null ? Math.round(cropWidthPx / TOOL_DPI * 25.4 * 10) / 10 : null;
  const cropHeightMm = cropHeightPx !== null ? Math.round(cropHeightPx / TOOL_DPI * 25.4 * 10) / 10 : null;
  const handles: Array<{ id: CropDrag['kind']; label: string }> = [
    { id: 'nw', label: 'Resize from top-left corner' },
    { id: 'n', label: 'Resize from top edge' },
    { id: 'ne', label: 'Resize from top-right corner' },
    { id: 'e', label: 'Resize from right edge' },
    { id: 'se', label: 'Resize from bottom-right corner' },
    { id: 's', label: 'Resize from bottom edge' },
    { id: 'sw', label: 'Resize from bottom-left corner' },
    { id: 'w', label: 'Resize from left edge' },
  ];

  return <div className="grid-2 passport-maker-grid">
    <section className="card">
      <h2>1. Choose a country &amp; category</h2>
      <p className="small">Every published category supports “Auto-crop to spec” and manual cropping. Official-source notes are shown with the result.</p>
      <div className="field">
        <label htmlFor="photo-country">Country or territory</label>
        <select id="photo-country" value={countryCode} onChange={(event) => changeCountry(event.target.value)}>
          <option value="">Select a country or territory</option>
          {WORLD_COUNTRIES.map((item) => <option value={item.code} key={item.code}>{item.name} ({item.code})</option>)}
        </select>
        <small>{WORLD_COUNTRIES.length} ISO 3166-1 alpha-2 country/territory entries are listed.</small>
      </div>
      <div className="field">
        <label htmlFor="photo-category">Photo category</label>
        <select id="photo-category" value={specSlug} disabled={!countryCode || categories.length === 0} onChange={(event) => changeCategory(event.target.value)}>
          <option value="">{countryCode && categories.length === 0 ? 'Requirements being verified' : 'Select a category'}</option>
          {categories.map((spec) => <option value={spec.slug} key={spec.slug}>{spec.categoryLabel}</option>)}
        </select>
      </div>
      {countryCode && categories.length === 0 ? <div className="catalog-status"><strong>Requirements being verified</strong><span>Published categories for {country?.name} appear as soon as their official sources are verified.</span></div> : null}
      {selectedSpec ? <div className="selected-photo-spec"><div className="notice notice-primary"><strong>{selectedSpec.categoryLabel}</strong><p className="small">Source checked {selectedSpec.lastVerifiedDate}. <a href={selectedSpec.officialSourceUrl} target="_blank" rel="noreferrer">Official source</a></p></div><PhotoSpecDetails spec={selectedSpec} /></div> : null}

      <div className="divider" />
      <h2>2. Upload your photo</h2>
      <label className="upload-zone">
        <strong>{file ? 'Choose a different photo' : 'Upload a photo'}</strong>
        <span>Your photo is previewed locally; it is not uploaded for processing.</span>
        <input type="file" accept="image/*" onChange={(event) => chooseFile(event.target.files?.[0])} />
      </label>
        {file ? <div className="output-meta"><span><strong>{file.name}</strong></span><span>{formatBytes(file.size)}</span></div> : null}
      </section>

    <section className="card">
      <h2>Preview &amp; compliance</h2>
      {resultUrl ? <div className="preview-wrap photo-result-preview"><img src={resultUrl} alt="Processed passport photo preview" /></div> : previewUrl ? <div
        ref={previewRef}
        className={`preview-wrap image-edit-preview photo-crop-preview ${editable && !result ? 'crop-active' : ''}`}
        onPointerDown={editable && !result ? startDrag('move') : undefined}
        onPointerMove={editable && !result ? moveDrag : undefined}
        onPointerUp={editable && !result ? endDrag : undefined}
        onPointerCancel={editable && !result ? endDrag : undefined}
      >
        <img src={previewUrl} alt="Passport photo upload preview" draggable={false} />
        {editable && !result ? <div className="crop-selection" style={{ left: `${crop.x * 100}%`, top: `${crop.y * 100}%`, width: `${crop.width * 100}%`, height: `${crop.height * 100}%` }} aria-label="Highlight crop box: drag inside to move, use the handles to resize">
          {handles.map((handle) => <span
            key={handle.id}
            className={`crop-handle crop-handle-${handle.id}`}
            role="button"
            aria-label={handle.label}
            onPointerDown={startDrag(handle.id)}
          />)}
        </div> : null}
      </div> : <div className="preview-wrap"><div className="preview-placeholder">Your photo preview will appear here.</div></div>}

      {editable && selectedSpec ? <div className="photo-editor-controls">
        <div className="divider" />
        <h3>Crop &amp; size locally</h3>
        <p className="small muted">Drag inside the box to move it; drag the corner or edge handles to resize. Pixel and millimetre values stay in sync {aspectLock ? 'and keep the official aspect ratio' : 'independently'}.</p>
        {preset ? <p className="small"><strong>Official target from this preset:</strong> {preset.basis}.</p> : null}
        <div className="form-row">
          <div className="field"><label htmlFor="photo-crop-x">X (%)</label><input id="photo-crop-x" type="number" min="0" max="100" value={Math.round(crop.x * 10_000) / 100} onChange={(event) => updateCropPosition('x', event.target.value)} /></div>
          <div className="field"><label htmlFor="photo-crop-y">Y (%)</label><input id="photo-crop-y" type="number" min="0" max="100" value={Math.round(crop.y * 10_000) / 100} onChange={(event) => updateCropPosition('y', event.target.value)} /></div>
        </div>
        <div className="form-row">
          <div className="field"><label htmlFor="photo-crop-width-px">Width (px)</label><input id="photo-crop-width-px" type="number" min={MIN_BOX_PX} max={sourceDims?.width ?? undefined} value={cropWidthPx ?? ''} disabled={!sourceDims} onChange={(event) => { const value = Number(event.target.value); if (Number.isFinite(value) && sourceDims) applyBoxSize(clamp(value, MIN_BOX_PX, sourceDims.width) / sourceDims.width, null, aspectLock); }} /></div>
          <div className="field"><label htmlFor="photo-crop-height-px">Height (px)</label><input id="photo-crop-height-px" type="number" min={MIN_BOX_PX} max={sourceDims?.height ?? undefined} value={cropHeightPx ?? ''} disabled={!sourceDims} onChange={(event) => { const value = Number(event.target.value); if (Number.isFinite(value) && sourceDims) applyBoxSize(null, clamp(value, MIN_BOX_PX, sourceDims.height) / sourceDims.height, aspectLock); }} /></div>
        </div>
        <div className="form-row">
          <div className="field"><label htmlFor="photo-crop-width-mm">Width (mm @ 300 dpi)</label><input id="photo-crop-width-mm" type="number" min={Math.round(MIN_BOX_PX / TOOL_DPI * 25.4 * 10) / 10} step="0.1" value={cropWidthMm ?? ''} disabled={!sourceDims} onChange={(event) => { const value = Number(event.target.value); if (Number.isFinite(value) && sourceDims) applyBoxSize(clamp(value * TOOL_DPI / 25.4, MIN_BOX_PX, sourceDims.width) / sourceDims.width, null, aspectLock); }} /></div>
          <div className="field"><label htmlFor="photo-crop-height-mm">Height (mm @ 300 dpi)</label><input id="photo-crop-height-mm" type="number" min={Math.round(MIN_BOX_PX / TOOL_DPI * 25.4 * 10) / 10} step="0.1" value={cropHeightMm ?? ''} disabled={!sourceDims} onChange={(event) => { const value = Number(event.target.value); if (Number.isFinite(value) && sourceDims) applyBoxSize(null, clamp(value * TOOL_DPI / 25.4, MIN_BOX_PX, sourceDims.height) / sourceDims.height, aspectLock); }} /></div>
        </div>
        <label className="checkbox-row"><input type="checkbox" checked={aspectLock} onChange={(event) => setAspectLock(event.target.checked)} /> Lock to the official aspect ratio{preset ? ` (${selectedSpec.aspectRatio ?? `${Math.round(preset.aspect * 1000) / 1000}:1`})` : ''}</label>
        {!exactOutput && preset ? <div className="form-row">
          <div className="field"><label htmlFor="photo-output-width">Output width (px)</label><input id="photo-output-width" type="number" step="1" min={1} max={selectedSpec.digitalMaxWidthPx} value={outputWidth} onChange={(event) => updateOutput('width', event.target.value)} /></div>
          <div className="field"><label htmlFor="photo-output-height">Output height (px)</label><input id="photo-output-height" type="number" step="1" min={1} max={selectedSpec.digitalMaxHeightPx} value={outputHeight} onChange={(event) => updateOutput('height', event.target.value)} /></div>
        </div> : null}
        {exactOutput && selectedSpec ? <p className="small"><strong>Output:</strong> exactly {selectedSpec.digitalExactWidthPx} × {selectedSpec.digitalExactHeightPx} px</p> : null}
        <div className="form-actions">
          <button className="button button-primary" type="button" onClick={() => process(true)} disabled={busy}>{busy ? 'Processing…' : 'Auto-crop to spec'}</button>
          <button className="button button-secondary" type="button" onClick={() => process(false)} disabled={busy}>Apply manual crop &amp; size</button>
        </div>
        <p className="small muted">Auto-crop fills the official target aspect and size from this preset — with head/eye placement when the record publishes verified composition rules, and a centered frame otherwise. Manual crop is always available.</p>
      </div> : <div className="disabled-control">
        <strong>Crop &amp; export</strong>
        <p className="small">Available as soon as a photo and a published category are selected. Choose a country and category above.</p>
        <button className="button button-primary" type="button" disabled>Select a category to crop</button>
      </div>}

      {error ? <div className="notice notice-error photo-notice" role="alert">{error}</div> : null}
      {result ? <div className="notice notice-success photo-result-meta"><strong>Preview ready — full pack requires authorization</strong><p className="small">{result.width} × {result.height} px · {formatBytes(result.blob.size)} · {result.blob.type}</p><p className="small"><strong>Numeric output checks passed</strong></p><ul className="photo-check-list">{result.checks.map((check) => <li key={check}>{check}</li>)}</ul>{result.headHeightPercent !== undefined ? <p className="small">Estimated head height: {result.headHeightPercent.toFixed(1)}% · estimated eye line: {result.eyeLinePercentFromBottom?.toFixed(1)}% from bottom</p> : null}{result.warnings.map((warning) => <p className="small" key={warning}>{warning}</p>)}<p className="small">These are objective output checks, not a determination of official compliance.</p></div> : null}
      {result && officialNotes.length ? <div className="notice notice-warning photo-notice"><strong>Official-rules notes — information only, cropping stays available</strong><ul className="photo-check-list">{officialNotes.map((note) => <li key={note} className="small">{note}</li>)}</ul></div> : null}
      {notice ? <div className="notice notice-primary photo-notice">{notice}</div> : null}
      {result && selectedSpec ? <div className="form-actions"><PaidExportButton tool="passport-full" confirmBeforeCharge specSlug={selectedSpec.slug} label="Download full passport pack" busyLabel="Authorizing passport pack…" revision={JSON.stringify([selectedSpec.slug, result.crop, result.width, result.height, file?.name])} getOutput={async () => ({ blob: await createPassportDownloadPack(result, selectedSpec), filename: `${selectedSpec.slug}-passport-pack.zip` })} /><button className="button button-secondary" type="button" onClick={resetResult}>Adjust crop</button></div> : null}
      {result ? <p className="small muted preview-only-note">Preview only. The full pack contains the digital file, a verified-size print sheet, and a manifest. It costs 1 credit unless Job-Search Pass or an owner-created email-access grant covers it.</p> : null}
      <div className="notice notice-warning photo-disclaimer">{PHOTO_DISCLAIMER}</div>
      <p className="small muted">Software cannot verify colour space or compression ratio, or judge expression, glasses, shadows, clothing, recency, originality, and official acceptance. Review the complete official instructions yourself.</p>
    </section>
  </div>;
}
