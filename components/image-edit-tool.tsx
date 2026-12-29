'use client';

import { useEffect, useState } from 'react';
import { downloadBlob, formatBytes } from '@/lib/image';
import { fileNameWithoutExtension } from '@/lib/format';
import {
  createImageBatchZip,
  cropImage,
  rotateImage,
  type ImageFormat,
} from '@/lib/image-edit';

export type ImageEditMode = 'crop' | 'rotate' | 'batch';

export function ImageEditTool({ mode }: { mode: ImageEditMode }) {
  const [files, setFiles] = useState<File[]>([]);
  const [previewUrl, setPreviewUrl] = useState('');
  const [result, setResult] = useState<Blob | null>(null);
  const [resultMeta, setResultMeta] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [crop, setCrop] = useState({ x: '10', y: '10', width: '80', height: '80' });
  const [aspect, setAspect] = useState('free');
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

  useEffect(() => {
    if (!files.length || mode === 'batch') { setPreviewUrl(''); return; }
    const url = URL.createObjectURL(files[0]);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [files, mode]);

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

  function applyAspect(value: string) {
    setAspect(value);
    if (value === 'free') return;
    const [ratioWidth, ratioHeight] = value.split(':').map(Number);
    let cropWidth = 80;
    let cropHeight = cropWidth * ratioHeight / ratioWidth;
    if (cropHeight > 80) { cropHeight = 80; cropWidth = cropHeight * ratioWidth / ratioHeight; }
    setCrop({ x: String((100 - cropWidth) / 2), y: String((100 - cropHeight) / 2), width: String(cropWidth), height: String(cropHeight) });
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

  return <div className="grid-2">
    <section className="card">
      <h2>{mode === 'crop' ? 'Crop image' : mode === 'rotate' ? 'Rotate image' : 'Batch image tools'}</h2>
      <p className="small">Your images stay in this browser. No upload or AI processing is used.</p>
      <label className="upload-zone"><strong>{files.length ? mode === 'batch' ? `${files.length} image${files.length === 1 ? '' : 's'} selected` : files[0].name : mode === 'batch' ? 'Choose images' : 'Choose an image'}</strong><span>JPG, PNG, WebP, or another browser-supported image{mode === 'batch' ? ' · up to 20' : ''}</span><input type="file" accept="image/*" multiple={mode === 'batch'} onChange={(event) => chooseFiles(event.target.files)} /></label>
      {files.length ? <p className="small muted">{mode === 'batch' ? `${files.length} files · ${formatBytes(files.reduce((total, file) => total + file.size, 0))}` : formatBytes(files[0].size)}</p> : null}

      {(mode === 'crop' || (mode === 'batch' && batchAction === 'crop')) ? <>
        <div className="field"><label htmlFor="crop-aspect">Aspect ratio</label><select id="crop-aspect" value={aspect} onChange={(event) => applyAspect(event.target.value)}><option value="free">Free crop</option><option value="1:1">1:1</option><option value="4:3">4:3</option><option value="3:2">3:2</option><option value="16:9">16:9</option></select></div>
        <div className="form-row"><div className="field"><label htmlFor="crop-x">X (%)</label><input id="crop-x" type="number" min="0" max="100" value={crop.x} onChange={(event) => setCrop({ ...crop, x: event.target.value })} /></div><div className="field"><label htmlFor="crop-y">Y (%)</label><input id="crop-y" type="number" min="0" max="100" value={crop.y} onChange={(event) => setCrop({ ...crop, y: event.target.value })} /></div></div>
        <div className="form-row"><div className="field"><label htmlFor="crop-width">Width (%)</label><input id="crop-width" type="number" min="1" max="100" value={crop.width} onChange={(event) => setCrop({ ...crop, width: event.target.value })} /></div><div className="field"><label htmlFor="crop-height">Height (%)</label><input id="crop-height" type="number" min="1" max="100" value={crop.height} onChange={(event) => setCrop({ ...crop, height: event.target.value })} /></div></div>
      </> : null}
      {mode === 'rotate' ? <div className="field"><label htmlFor="image-rotation">Rotation</label><select id="image-rotation" value={angle} onChange={(event) => setAngle(event.target.value)}><option value="90">90° clockwise</option><option value="180">180°</option><option value="270">90° counterclockwise</option></select></div> : null}
      {(mode === 'crop' || mode === 'rotate') ? <div className="form-row"><div className="field"><label htmlFor="image-edit-format">Output format</label><select id="image-edit-format" value={format} onChange={(event) => setFormat(event.target.value as ImageFormat)}><option value="image/png">PNG</option><option value="image/jpeg">JPG</option><option value="image/webp">WebP</option></select></div><div className="field"><label htmlFor="image-edit-quality">Quality (%)</label><input id="image-edit-quality" type="number" min="35" max="100" value={quality} onChange={(event) => setQuality(event.target.value)} /></div></div> : null}
      {mode === 'batch' ? <>
        <div className="field"><label htmlFor="batch-action">Action</label><select id="batch-action" value={batchAction} onChange={(event) => setBatchAction(event.target.value as typeof batchAction)}><option value="resize">Resize</option><option value="crop">Crop</option><option value="convert">Convert</option><option value="rotate">Rotate</option></select></div>
        {batchAction === 'resize' ? <><div className="form-row"><div className="field"><label htmlFor="batch-width">Width (px)</label><input id="batch-width" type="number" min="1" value={width} onChange={(event) => setWidth(event.target.value)} /></div><div className="field"><label htmlFor="batch-height">Height (px)</label><input id="batch-height" type="number" min="1" value={height} onChange={(event) => setHeight(event.target.value)} /></div></div><label className="checkbox-row"><input type="checkbox" checked={maintainAspect} onChange={(event) => setMaintainAspect(event.target.checked)} /> Maintain aspect ratio using width</label></> : null}
        {batchAction === 'rotate' ? <div className="field"><label htmlFor="batch-rotation">Rotation</label><select id="batch-rotation" value={batchAngle} onChange={(event) => setBatchAngle(event.target.value)}><option value="90">90° clockwise</option><option value="180">180°</option><option value="270">90° counterclockwise</option></select></div> : null}
        {batchAction !== 'rotate' ? <div className="form-row"><div className="field"><label htmlFor="batch-format">Format</label><select id="batch-format" value={batchFormat} onChange={(event) => setBatchFormat(event.target.value as ImageFormat)}><option value="image/jpeg">JPG</option><option value="image/png">PNG</option><option value="image/webp">WebP</option></select></div><div className="field"><label htmlFor="batch-quality">Quality (%)</label><input id="batch-quality" type="number" min="35" max="100" value={batchQuality} onChange={(event) => setBatchQuality(event.target.value)} /></div></div> : null}
      </> : null}
      {error ? <div className="notice notice-error" role="alert">{error}</div> : null}
      <div className="form-actions"><button className="button button-primary" type="button" onClick={process} disabled={!files.length || busy}>{busy ? 'Processing…' : mode === 'batch' ? 'Create ZIP' : mode === 'crop' ? 'Crop image' : 'Rotate image'}</button><button className="button button-secondary" type="button" onClick={save} disabled={!result}>Download result</button></div>
    </section>
    <section className="card"><h2>Preview &amp; result</h2>{previewUrl ? <div className="preview-wrap"><img src={previewUrl} alt="Selected upload preview" /></div> : <div className="preview-wrap"><div className="preview-placeholder">Your image preview will appear here.</div></div>}{result ? <div className="notice notice-success" style={{ marginTop: 16 }}><strong>Ready to download</strong><p className="small">{resultMeta} · {formatBytes(result.size)} · {result.type}</p></div> : <p className="small muted">Process the image to see its output.</p>}<div className="divider" /><p className="small muted">Batch outputs are packaged in a ZIP. Review crop, rotation, dimensions, and usage rights before sharing.</p></section>
  </div>;
}
