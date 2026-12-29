'use client';

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { downloadBlob, formatBytes } from '@/lib/image';
import { fileNameWithoutExtension } from '@/lib/format';
import {
  createImageBatchZip,
  cropImage,
  rotateImage,
  type ImageFormat,
} from '@/lib/image-edit';

export type ImageEditMode = 'crop' | 'rotate' | 'batch';
type CropMode = 'numeric' | 'box' | 'highlight';

function clamp(value: number, min = 0, max = 100) {
  return Math.max(min, Math.min(max, value));
}

export function ImageEditTool({ mode }: { mode: ImageEditMode }) {
  const [files, setFiles] = useState<File[]>([]);
  const [previewUrl, setPreviewUrl] = useState('');
  const [resultUrl, setResultUrl] = useState('');
  const [result, setResult] = useState<Blob | null>(null);
  const [resultMeta, setResultMeta] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [crop, setCrop] = useState({ x: '10', y: '10', width: '80', height: '80' });
  const [cropMode, setCropMode] = useState<CropMode>('box');
  const [aspect, setAspect] = useState('free');
  const [customAspect, setCustomAspect] = useState('');
  const [angle, setAngle] = useState('90');
  const [format, setFormat] = useState<ImageFormat>('image/png');
  const [quality, setQuality] = useState('92');
  const [batchAction, setBatchAction] = useState<'resize' | 'crop' | 'convert' | 'rotate'>('resize');
  const [width, setWidth] = useState('1000');
  const [height, setHeight] = useState('1000');
  const [maintainAspect, setMaintainAspect] = useState(true);
  const [batchFormat, setBatchFormat] = useState<ImageFormat>('image/jpeg');
  const [batchQuality, setBatchQuality] = useState('85');
  const [batchAngle, setBatchAngle] = useState('90');
  const cropDrag = useRef<{ x: number; y: number } | null>(null);
  const rotationDrag = useRef(false);
  const cropEnabled = mode === 'crop' || (mode === 'batch' && batchAction === 'crop');
  const rotationEnabled = mode === 'rotate' || (mode === 'batch' && batchAction === 'rotate');
  const currentAngle = mode === 'rotate' ? angle : batchAngle;
  const changeAngle = (value: string) => mode === 'rotate' ? setAngle(value) : setBatchAngle(value);

  useEffect(() => {
    if (!files.length) { setPreviewUrl(''); return; }
    const url = URL.createObjectURL(files[0]);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [files]);

  useEffect(() => {
    if (!result) { setResultUrl(''); return; }
    const url = URL.createObjectURL(result);
    setResultUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [result]);

  function chooseFiles(selected: FileList | null) {
    const next = Array.from(selected ?? []);
    setError(''); setResult(null); setResultMeta('');
    if (mode === 'batch') {
      if (next.length > 20) { setFiles([]); setError('Choose up to 20 images.'); return; }
      setFiles(next);
    } else {
      if (next.some((file) => !file.type.startsWith('image/'))) { setFiles([]); setError('Choose an image file.'); return; }
      setFiles(next.slice(0, 1));
    }
  }

  function centeredCrop(ratioWidth: number, ratioHeight: number) {
    let cropWidth = 80;
    let cropHeight = cropWidth * ratioHeight / ratioWidth;
    if (cropHeight > 80) { cropHeight = 80; cropWidth = cropHeight * ratioWidth / ratioHeight; }
    setCrop({ x: String((100 - cropWidth) / 2), y: String((100 - cropHeight) / 2), width: String(cropWidth), height: String(cropHeight) });
  }

  function applyAspect(value: string) {
    setAspect(value);
    if (value === 'free' || value === 'custom') return;
    const [ratioWidth, ratioHeight] = value.split(':').map(Number);
    if (ratioWidth > 0 && ratioHeight > 0) centeredCrop(ratioWidth, ratioHeight);
  }

  function applyCustomAspect() {
    const match = customAspect.trim().match(/^(\d+(?:\.\d+)?)\s*[:/]\s*(\d+(?:\.\d+)?)$/);
    const ratioWidth = Number(match?.[1]);
    const ratioHeight = Number(match?.[2]);
    if (!match || !Number.isFinite(ratioWidth) || !Number.isFinite(ratioHeight) || ratioWidth <= 0 || ratioHeight <= 0) {
      setError('Enter a custom aspect ratio such as 5:4 or 16:9.');
      return;
    }
    setError(''); setAspect('custom'); centeredCrop(ratioWidth, ratioHeight);
  }

  function cropPoint(event: ReactPointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    return {
      x: clamp((event.clientX - rect.left) / Math.max(1, rect.width) * 100),
      y: clamp((event.clientY - rect.top) / Math.max(1, rect.height) * 100),
    };
  }

  function startCrop(event: ReactPointerEvent<HTMLDivElement>) {
    if (!cropEnabled || cropMode === 'numeric') return;
    event.preventDefault();
    const point = cropPoint(event);
    cropDrag.current = point;
    event.currentTarget.setPointerCapture(event.pointerId);
    setCrop({ x: String(point.x), y: String(point.y), width: '0', height: '0' });
  }

  function moveCrop(event: ReactPointerEvent<HTMLDivElement>) {
    const start = cropDrag.current;
    if (!start) return;
    const point = cropPoint(event);
    const x = Math.min(start.x, point.x);
    const y = Math.min(start.y, point.y);
    setCrop({ x: String(x), y: String(y), width: String(Math.abs(point.x - start.x)), height: String(Math.abs(point.y - start.y)) });
  }

  function endCrop(event: ReactPointerEvent<HTMLDivElement>) {
    if (!cropDrag.current) return;
    const point = cropPoint(event);
    const start = cropDrag.current;
    const x = Math.min(start.x, point.x);
    const y = Math.min(start.y, point.y);
    setCrop({ x: String(x), y: String(y), width: String(Math.max(1, Math.abs(point.x - start.x))), height: String(Math.max(1, Math.abs(point.y - start.y))) });
    cropDrag.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  }

  function rotationPoint(event: ReactPointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - (rect.left + rect.width / 2);
    const y = event.clientY - (rect.top + rect.height / 2);
    const degrees = Math.atan2(y, x) * 180 / Math.PI + 90;
    changeAngle(String(Math.round(degrees * 10) / 10));
  }

  function startRotation(event: ReactPointerEvent<HTMLDivElement>) {
    if (!rotationEnabled) return;
    rotationDrag.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
    rotationPoint(event);
  }

  function moveRotation(event: ReactPointerEvent<HTMLDivElement>) {
    if (rotationDrag.current) rotationPoint(event);
  }

  function endRotation(event: ReactPointerEvent<HTMLDivElement>) {
    rotationDrag.current = false;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  }

  function rotationControls(id: string, value: string, onChange: (value: string) => void) {
    const current = Number(value) || 0;
    const change = (delta: number) => onChange(String(((current + delta) % 360 + 360) % 360));
    return <div className="field rotation-controls">
      <label htmlFor={id}>Rotation angle (degrees)</label>
      <input id={id} type="number" step="0.1" value={value} onChange={(event) => onChange(event.target.value)} />
      <small>Use the buttons, type any angle, or drag around the image preview.</small>
      <div className="form-actions"><button type="button" className="button button-secondary" onClick={() => change(-90)}>↺ 90° left</button><button type="button" className="button button-secondary" onClick={() => change(90)}>↻ 90° right</button><button type="button" className="button button-secondary" onClick={() => change(180)}>180°</button><button type="button" className="button button-secondary" onClick={() => onChange('0')}>Reset</button></div>
    </div>;
  }

  async function process() {
    if (!files.length) return;
    setBusy(true); setError(''); setResult(null); setResultMeta('');
    try {
      if (mode === 'crop') {
        const output = await cropImage(files[0], {
          x: Number(crop.x) / 100, y: Number(crop.y) / 100,
          width: Number(crop.width) / 100, height: Number(crop.height) / 100,
        }, format, Number(quality) / 100);
        setResult(output.blob); setResultMeta(`${output.width} × ${output.height} px`);
      } else if (mode === 'rotate') {
        const output = await rotateImage(files[0], Number(angle), format, Number(quality) / 100);
        setResult(output.blob); setResultMeta(`${output.width} × ${output.height} px`);
      } else {
        const blob = await createImageBatchZip(files, {
          action: batchAction,
          width: Number(width), height: Number(height), maintainAspect,
          crop: { x: Number(crop.x) / 100, y: Number(crop.y) / 100, width: Number(crop.width) / 100, height: Number(crop.height) / 100 },
          format: batchAction === 'rotate' ? 'image/png' : batchFormat, quality: Number(batchQuality) / 100, angle: Number(batchAngle),
        });
        setResult(blob); setResultMeta(`${files.length} processed image${files.length === 1 ? '' : 's'}`);
      }
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'The image could not be processed.'); }
    finally { setBusy(false); }
  }

  function save() {
    if (!result || !files[0]) return;
    const base = mode === 'batch' ? 'applykit-image-batch' : fileNameWithoutExtension(files[0].name);
    const suffix = mode === 'crop' ? 'cropped' : mode === 'rotate' ? 'rotated' : 'batch.zip';
    const extension = mode === 'batch' ? '' : result.type === 'image/jpeg' ? 'jpg' : result.type === 'image/webp' ? 'webp' : 'png';
    downloadBlob(result, mode === 'batch' ? `${base}.zip` : `${base}-${suffix}.${extension}`);
  }

  const interactiveCrop = cropEnabled && cropMode !== 'numeric';
  const previewStyle = rotationEnabled ? { transform: `rotate(${Number(currentAngle) || 0}deg)` } : undefined;

  return <div className="grid-2">
    <section className="card">
      <h2>{mode === 'crop' ? 'Crop image' : mode === 'rotate' ? 'Rotate image' : 'Batch image tools'}</h2>
      <p className="small">Your images stay in this browser. No upload or AI processing is used.</p>
      <label className="upload-zone"><strong>{files.length ? mode === 'batch' ? `${files.length} image${files.length === 1 ? '' : 's'} selected` : files[0].name : mode === 'batch' ? 'Choose images' : 'Choose an image'}</strong><span>JPG, PNG, WebP, or another browser-supported image{mode === 'batch' ? ' · up to 20' : ''}</span><input type="file" accept="image/*" multiple={mode === 'batch'} onChange={(event) => chooseFiles(event.target.files)} /></label>
      {files.length ? <p className="small muted">{mode === 'batch' ? `${files.length} files · ${formatBytes(files.reduce((total, file) => total + file.size, 0))}` : formatBytes(files[0].size)}</p> : null}

      {(mode === 'crop' || (mode === 'batch' && batchAction === 'crop')) ? <>
        <div className="field"><label htmlFor="crop-method">Crop method</label><select id="crop-method" value={cropMode} onChange={(event) => setCropMode(event.target.value as CropMode)}><option value="numeric">Numeric rectangle</option><option value="box">Box crop — drag on preview</option><option value="highlight">Highlight box crop — drag on preview</option></select></div>
        <div className="field"><label htmlFor="crop-aspect">Aspect ratio preset</label><select id="crop-aspect" value={aspect} onChange={(event) => applyAspect(event.target.value)}><option value="free">Free crop</option><option value="1:1">1:1</option><option value="4:3">4:3</option><option value="3:2">3:2</option><option value="16:9">16:9</option><option value="custom">Custom ratio</option></select></div>
        {aspect === 'custom' ? <div className="field"><label htmlFor="crop-custom-ratio">Custom aspect ratio</label><div className="form-actions"><input id="crop-custom-ratio" value={customAspect} onChange={(event) => setCustomAspect(event.target.value)} placeholder="Example: 5:4" /><button type="button" className="button button-secondary" onClick={applyCustomAspect}>Apply ratio</button></div></div> : null}
        <div className="form-row"><div className="field"><label htmlFor="crop-x">X (%)</label><input id="crop-x" type="number" min="0" max="100" value={crop.x} onChange={(event) => setCrop({ ...crop, x: event.target.value })} /></div><div className="field"><label htmlFor="crop-y">Y (%)</label><input id="crop-y" type="number" min="0" max="100" value={crop.y} onChange={(event) => setCrop({ ...crop, y: event.target.value })} /></div></div>
        <div className="form-row"><div className="field"><label htmlFor="crop-width">Width (%)</label><input id="crop-width" type="number" min="1" max="100" value={crop.width} onChange={(event) => setCrop({ ...crop, width: event.target.value })} /></div><div className="field"><label htmlFor="crop-height">Height (%)</label><input id="crop-height" type="number" min="1" max="100" value={crop.height} onChange={(event) => setCrop({ ...crop, height: event.target.value })} /></div></div>
      </> : null}
      {mode === 'rotate' ? rotationControls('image-rotation', angle, setAngle) : null}
      {(mode === 'crop' || mode === 'rotate') ? <div className="form-row"><div className="field"><label htmlFor="image-edit-format">Output format</label><select id="image-edit-format" value={format} onChange={(event) => setFormat(event.target.value as ImageFormat)}><option value="image/png">PNG</option><option value="image/jpeg">JPG</option><option value="image/webp">WebP</option></select></div><div className="field"><label htmlFor="image-edit-quality">Quality (%)</label><input id="image-edit-quality" type="number" min="35" max="100" value={quality} onChange={(event) => setQuality(event.target.value)} /></div></div> : null}
      {mode === 'batch' ? <>
        <div className="field"><label htmlFor="batch-action">Action</label><select id="batch-action" value={batchAction} onChange={(event) => setBatchAction(event.target.value as typeof batchAction)}><option value="resize">Resize</option><option value="crop">Crop</option><option value="convert">Convert</option><option value="rotate">Rotate</option></select></div>
        {batchAction === 'resize' ? <><div className="form-row"><div className="field"><label htmlFor="batch-width">Width (px)</label><input id="batch-width" type="number" min="1" value={width} onChange={(event) => setWidth(event.target.value)} /></div><div className="field"><label htmlFor="batch-height">Height (px)</label><input id="batch-height" type="number" min="1" value={height} onChange={(event) => setHeight(event.target.value)} /></div></div><label className="checkbox-row"><input type="checkbox" checked={maintainAspect} onChange={(event) => setMaintainAspect(event.target.checked)} /> Maintain aspect ratio using width</label></> : null}
        {batchAction === 'rotate' ? rotationControls('batch-rotation', batchAngle, setBatchAngle) : null}
        {batchAction !== 'rotate' ? <div className="form-row"><div className="field"><label htmlFor="batch-format">Format</label><select id="batch-format" value={batchFormat} onChange={(event) => setBatchFormat(event.target.value as ImageFormat)}><option value="image/jpeg">JPG</option><option value="image/png">PNG</option><option value="image/webp">WebP</option></select></div><div className="field"><label htmlFor="batch-quality">Quality (%)</label><input id="batch-quality" type="number" min="35" max="100" value={batchQuality} onChange={(event) => setBatchQuality(event.target.value)} /></div></div> : null}
      </> : null}
      {error ? <div className="notice notice-error" role="alert">{error}</div> : null}
      <div className="form-actions"><button className="button button-primary" type="button" onClick={process} disabled={!files.length || busy}>{busy ? 'Processing…' : mode === 'batch' ? 'Create ZIP' : mode === 'crop' ? 'Crop image' : 'Rotate image'}</button><button className="button button-secondary" type="button" onClick={save} disabled={!result}>Download result</button></div>
    </section>
    <section className="card"><h2>Preview &amp; result</h2>
      {previewUrl ? <div
        className={`preview-wrap image-edit-preview ${interactiveCrop ? 'crop-active' : ''} ${cropMode === 'highlight' && interactiveCrop ? 'crop-highlight' : ''}`}
        onPointerDown={interactiveCrop ? startCrop : rotationEnabled ? startRotation : undefined}
        onPointerMove={interactiveCrop ? moveCrop : rotationEnabled ? moveRotation : undefined}
        onPointerUp={interactiveCrop ? endCrop : rotationEnabled ? endRotation : undefined}
        onPointerCancel={interactiveCrop ? endCrop : rotationEnabled ? endRotation : undefined}
      >
        <img src={previewUrl} alt="Selected upload preview" style={previewStyle} />
        {interactiveCrop ? <div className="crop-selection" style={{ left: `${crop.x}%`, top: `${crop.y}%`, width: `${crop.width}%`, height: `${crop.height}%` }} aria-label="Drag to define crop box" /> : null}
      </div> : <div className="preview-wrap"><div className="preview-placeholder">Your image preview will appear here.</div></div>}
      {interactiveCrop ? <p className="small muted">Drag on the image to draw a crop box. {cropMode === 'highlight' ? 'The area outside the box is highlighted.' : 'The selected box will be cropped.'} Numeric fields remain available for precise adjustments.</p> : null}
      {rotationEnabled ? <p className="small muted">The preview rotates live. Drag around the image or enter a custom angle; the downloaded canvas uses the same angle.</p> : null}
      {resultUrl && mode !== 'batch' ? <div className="result-image-preview"><h3>Processed image</h3><img src={resultUrl} alt="Processed result preview" /></div> : null}
      {result ? <div className="notice notice-success" style={{ marginTop: 16 }}><strong>Ready to download</strong><p className="small">{resultMeta} · {formatBytes(result.size)} · {result.type}</p></div> : <p className="small muted">Process the image to see its output.</p>}<div className="divider" /><p className="small muted">Batch outputs are packaged in a ZIP. Review crop, rotation, dimensions, and usage rights before sharing.</p>
    </section>
  </div>;
}
