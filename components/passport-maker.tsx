'use client';

import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { WORLD_COUNTRIES } from '@/lib/countries';
import {
  categoriesForCountry,
  launchEnabledPhotoSpecs,
  photoSpecCropEnabled,
  PHOTO_DISCLAIMER,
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

type CropInput = { x: string; y: string; width: string; height: string };
type CropDrag = { pointerX: number; pointerY: number; cropX: number; cropY: number; width: number; height: number };

const DEFAULT_CROP: CropInput = { x: '10', y: '10', width: '80', height: '80' };

function clamp(value: number, min = 0, max = 100): number {
  return Math.max(min, Math.min(max, value));
}

function cropInputFromFraction(crop: PhotoCropFraction): CropInput {
  const percent = (value: number) => String(Math.round(value * 10_000) / 100);
  return { x: percent(crop.x), y: percent(crop.y), width: percent(crop.width), height: percent(crop.height) };
}

function cropFraction(crop: CropInput): PhotoCropFraction {
  return { x: Number(crop.x) / 100, y: Number(crop.y) / 100, width: Number(crop.width) / 100, height: Number(crop.height) / 100 };
}

export function PassportMaker() {
  const searchParams = useSearchParams();
  const [countryCode, setCountryCode] = useState('');
  const [specSlug, setSpecSlug] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [result, setResult] = useState<PhotoProcessResult | null>(null);
  const [resultUrl, setResultUrl] = useState('');
  const [crop, setCrop] = useState<CropInput>(DEFAULT_CROP);
  const [outputWidth, setOutputWidth] = useState('600');
  const [outputHeight, setOutputHeight] = useState('600');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const cropDrag = useRef<CropDrag | null>(null);
  const categories = useMemo(() => countryCode ? categoriesForCountry(countryCode) : [], [countryCode]);
  const selectedSpec = categories.find((spec) => spec.slug === specSlug);
  const country = WORLD_COUNTRIES.find((item) => item.code === countryCode);
  const editable = Boolean(file && selectedSpec && photoSpecCropEnabled(selectedSpec));
  const referenceOnly = Boolean(selectedSpec && !photoSpecCropEnabled(selectedSpec));
  const exactOutput = Boolean(selectedSpec?.digitalExactWidthPx && selectedSpec?.digitalExactHeightPx);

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
    setResult(null); setError(''); setNotice('');
    if (!selectedSpec) return;
    const width = selectedSpec.digitalExactWidthPx ?? selectedSpec.digitalMinWidthPx;
    const height = selectedSpec.digitalExactHeightPx ?? selectedSpec.digitalMinHeightPx;
    if (width && height) { setOutputWidth(String(width)); setOutputHeight(String(height)); }
  }, [selectedSpec]);

  function chooseFile(selected: File | undefined) {
    setError(''); setNotice(''); setResult(null);
    if (!selected) return;
    if (!selected.type.startsWith('image/')) {
      setError('Choose an image file.');
      return;
    }
    setFile(selected);
    setCrop(DEFAULT_CROP);
  }

  function changeCountry(value: string) {
    setCountryCode(value); setSpecSlug(''); setResult(null); setError(''); setNotice('');
  }

  function changeCategory(value: string) {
    setSpecSlug(value); setResult(null); setError(''); setNotice(''); setCrop(DEFAULT_CROP);
  }

  function updateCrop(key: keyof CropInput, value: string) {
    setCrop((current) => ({ ...current, [key]: value }));
    setResult(null); setError(''); setNotice('');
  }

  function updateOutput(key: 'width' | 'height', value: string) {
    if (key === 'width') setOutputWidth(value); else setOutputHeight(value);
    setResult(null); setError(''); setNotice('');
  }

  async function process(automatic: boolean) {
    if (!file || !selectedSpec || !photoSpecCropEnabled(selectedSpec)) return;
    setBusy(true); setError(''); setNotice(''); setResult(null);
    try {
      const output = exactOutput ? undefined : { width: Number(outputWidth), height: Number(outputHeight) };
      const processed = await processPhotoForSpec(file, selectedSpec, {
        automatic,
        crop: automatic ? undefined : cropFraction(crop),
        output,
      });
      setResult(processed);
      setCrop(cropInputFromFraction(processed.crop));
      setNotice(automatic
        ? 'Automatic placement is an estimate, not a compliance check. Review the head and eye positions and adjust manually if needed.'
        : 'Manual crop applied locally. Review the result before downloading.');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The photo could not be processed.');
    } finally {
      setBusy(false);
    }
  }

  function pointerPosition(event: ReactPointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX, y: event.clientY, width: Math.max(1, rect.width), height: Math.max(1, rect.height) };
  }

  function startCrop(event: ReactPointerEvent<HTMLDivElement>) {
    if (!editable || result) return;
    event.preventDefault();
    const point = pointerPosition(event);
    cropDrag.current = { pointerX: point.x, pointerY: point.y, cropX: Number(crop.x), cropY: Number(crop.y), width: Number(crop.width), height: Number(crop.height) };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function moveCrop(event: ReactPointerEvent<HTMLDivElement>) {
    const drag = cropDrag.current;
    if (!drag) return;
    const point = pointerPosition(event);
    const dx = (point.x - drag.pointerX) / point.width * 100;
    const dy = (point.y - drag.pointerY) / point.height * 100;
    setCrop((current) => ({
      ...current,
      x: String(clamp(drag.cropX + dx, 0, 100 - drag.width)),
      y: String(clamp(drag.cropY + dy, 0, 100 - drag.height)),
    }));
    setResult(null);
  }

  function endCrop(event: ReactPointerEvent<HTMLDivElement>) {
    if (!cropDrag.current) return;
    cropDrag.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  }

  return <div className="grid-2 passport-maker-grid">
    <section className="card">
      <h2>1. Choose a country &amp; category</h2>
      <p className="small">Upload is always available. Official-source requirement pages and editable presets are listed separately.</p>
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
          {categories.map((spec) => <option value={spec.slug} key={spec.slug}>{spec.categoryLabel}{photoSpecCropEnabled(spec) ? '' : ' — requirements only'}</option>)}
        </select>
      </div>
      {countryCode && categories.length === 0 ? <div className="catalog-status"><strong>Requirements being verified</strong><span>Crop and export stay disabled for {country?.name}.</span></div> : null}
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
        className={`preview-wrap image-edit-preview photo-crop-preview ${editable && !result ? 'crop-active' : ''}`}
        onPointerDown={editable && !result ? startCrop : undefined}
        onPointerMove={editable && !result ? moveCrop : undefined}
        onPointerUp={editable && !result ? endCrop : undefined}
        onPointerCancel={editable && !result ? endCrop : undefined}
      >
        <img src={previewUrl} alt="Passport photo upload preview" />
        {editable && !result ? <div className="crop-selection" style={{ left: `${crop.x}%`, top: `${crop.y}%`, width: `${crop.width}%`, height: `${crop.height}%` }} aria-label="Drag to move passport crop" /> : null}
      </div> : <div className="preview-wrap"><div className="preview-placeholder">Your photo preview will appear here.</div></div>}

      {editable && selectedSpec ? <div className="photo-editor-controls">
        <div className="divider" />
        <h3>Crop &amp; size locally</h3>
        <p className="small muted">Drag the rectangle to move it, or enter precise percentages. The crop is fitted to the output ratio without stretching.</p>
        {!exactOutput ? <div className="form-row"><div className="field"><label htmlFor="photo-output-width">Output width (px)</label><input id="photo-output-width" type="number" step="1" min={selectedSpec.digitalMinWidthPx ?? 1} max={selectedSpec.digitalMaxWidthPx} value={outputWidth} onChange={(event) => updateOutput('width', event.target.value)} /></div><div className="field"><label htmlFor="photo-output-height">Output height (px)</label><input id="photo-output-height" type="number" step="1" min={selectedSpec.digitalMinHeightPx ?? 1} max={selectedSpec.digitalMaxHeightPx} value={outputHeight} onChange={(event) => updateOutput('height', event.target.value)} /></div></div> : <p className="small"><strong>Output:</strong> exactly {selectedSpec.digitalExactWidthPx} × {selectedSpec.digitalExactHeightPx} px</p>}
        <div className="form-row"><div className="field"><label htmlFor="photo-crop-x">X (%)</label><input id="photo-crop-x" type="number" min="0" max="100" value={crop.x} onChange={(event) => updateCrop('x', event.target.value)} /></div><div className="field"><label htmlFor="photo-crop-y">Y (%)</label><input id="photo-crop-y" type="number" min="0" max="100" value={crop.y} onChange={(event) => updateCrop('y', event.target.value)} /></div></div>
        <div className="form-row"><div className="field"><label htmlFor="photo-crop-width">Width (%)</label><input id="photo-crop-width" type="number" min="1" max="100" value={crop.width} onChange={(event) => updateCrop('width', event.target.value)} /></div><div className="field"><label htmlFor="photo-crop-height">Height (%)</label><input id="photo-crop-height" type="number" min="1" max="100" value={crop.height} onChange={(event) => updateCrop('height', event.target.value)} /></div></div>
        <div className="form-actions"><button className="button button-primary" type="button" onClick={() => process(true)} disabled={busy}>{busy ? 'Processing…' : 'Auto-crop & size (estimate)'}</button><button className="button button-secondary" type="button" onClick={() => process(false)} disabled={busy}>Apply manual crop &amp; size</button></div>
        <p className="small muted">Automatic placement uses a local heuristic and may fail on difficult photos. Manual crop is always available.</p>
      </div> : <div className="disabled-control">
        <strong>{referenceOnly ? 'Requirements only' : 'Crop &amp; export'}</strong>
        <p className="small">{referenceOnly ? 'This official-source record is displayed for reference. Crop and export are disabled because alteration is prohibited, permission is not established, or a source conflict prevents safe editing.' : 'Available only when a photo, country, and verified editable category are selected.'}</p>
        <button className="button button-primary" type="button" disabled>{referenceOnly ? 'Crop unavailable — requirements only' : 'Crop to official specification'}</button>
      </div>}

      {error ? <div className="notice notice-error photo-notice" role="alert">{error}</div> : null}
      {result ? <div className="notice notice-success photo-result-meta"><strong>Preview ready — full pack requires authorization</strong><p className="small">{result.width} × {result.height} px · {formatBytes(result.blob.size)} · {result.blob.type}</p><p className="small"><strong>Numeric output checks passed</strong></p><ul className="photo-check-list">{result.checks.map((check) => <li key={check}>{check}</li>)}</ul>{result.headHeightPercent !== undefined ? <p className="small">Estimated head height: {result.headHeightPercent.toFixed(1)}% · estimated eye line: {result.eyeLinePercentFromBottom?.toFixed(1)}% from bottom</p> : null}{result.warnings.map((warning) => <p className="small" key={warning}>{warning}</p>)}<p className="small">These are objective output checks, not a determination of official compliance.</p></div> : null}
      {notice ? <div className="notice notice-primary photo-notice">{notice}</div> : null}
      {result && selectedSpec ? <div className="form-actions"><PaidExportButton tool="passport-full" confirmBeforeCharge specSlug={selectedSpec.slug} label="Download full passport pack" busyLabel="Authorizing passport pack…" revision={JSON.stringify([selectedSpec.slug, result.crop, result.width, result.height, file?.name])} getOutput={async () => ({ blob: await createPassportDownloadPack(result, selectedSpec), filename: `${selectedSpec.slug}-passport-pack.zip` })} /><button className="button button-secondary" type="button" onClick={() => { setResult(null); setNotice(''); setError(''); }}>Adjust crop</button></div> : null}
      {result ? <p className="small muted preview-only-note">Preview only. The full pack contains the digital file, a verified-size print sheet, and a manifest. It costs 1 credit unless Job-Search Pass or an owner-created email-access grant covers it.</p> : null}
      <div className="notice notice-warning photo-disclaimer">{PHOTO_DISCLAIMER}</div>
      <p className="small muted">Software cannot verify colour space or compression ratio, or judge expression, glasses, shadows, clothing, recency, originality, and official acceptance. Review the complete official instructions yourself.</p>
    </section>
  </div>;
}
