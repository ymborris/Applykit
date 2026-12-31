'use client';

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { downloadBlob, formatBytes } from '@/lib/image';
import { fileNameWithoutExtension } from '@/lib/format';
import {
  createImageBatchZip,
  cropImage,
  resizeCropBox,
  rotateImage,
  type CropResizeKind,
  type ImageFormat,
} from '@/lib/image-edit';

export type ImageEditMode = 'crop' | 'rotate' | 'batch';
type CropMode = 'numeric' | 'box' | 'highlight';
type CropDrag = {
  mode: 'draw' | 'move' | 'resize';
  kind?: CropResizeKind;
  pointerX: number;
  pointerY: number;
  cropX: number;
  cropY: number;
  width: number;
  height: number;
};

const cropResizeHandles: Array<{ id: CropResizeKind; label: string }> = [
  { id: 'nw', label: 'Resize from top-left corner' },
  { id: 'n', label: 'Resize from top edge' },
  { id: 'ne', label: 'Resize from top-right corner' },
  { id: 'e', label: 'Resize from right edge' },
  { id: 'se', label: 'Resize from bottom-right corner' },
  { id: 's', label: 'Resize from bottom edge' },
  { id: 'sw', label: 'Resize from bottom-left corner' },
  { id: 'w', label: 'Resize from left edge' },
];

function clamp(value: number, min = 0, max = 100) {
  return Math.max(min, Math.min(max, value));
}

export function ImageEditTool({ mode }: { mode: ImageEditMode }) {
  const [files, setFiles] = useState<File[]>([]);
  const [previewUrl, setPreviewUrl] = useState('');
  const [resultUrl, setResultUrl] = useState('');
  const [result, setResult] = useState<Blob | null>(null);
  const [resultMeta, setResultMeta] = useState('');
  const [previewZoom, setPreviewZoom] = useState(100);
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
  const [imageDims, setImageDims] = useState<{ width: number; height: number } | null>(null);
  const cropDrag = useRef<CropDrag | null>(null);
  const imageBoxRef = useRef<HTMLDivElement>(null);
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
    setError(''); setResult(null); setResultMeta(''); setPreviewZoom(100);
    if (mode === 'batch') {
      if (next.length > 20) { setFiles([]); setError('Choose up to 20 images.'); return; }
      setFiles(next);
    } else {
      if (next.some((file) => !file.type.startsWith('image/'))) { setFiles([]); setError('Choose an image file.'); return; }
      setFiles(next.slice(0, 1));
    }
  }

  function aspectRatioNumber(): number | null {
    if (aspect === 'free') return null;
    if (aspect === 'custom') {
      const match = customAspect.trim().match(/^(\d+(?:\.\d+)?)\s*[:\/]\s*(\d+(?:\.\d+)?)$/);
      const ratioWidth = Number(match?.[1]);
      const ratioHeight = Number(match?.[2]);
      return match && ratioWidth > 0 && ratioHeight > 0 ? ratioWidth / ratioHeight : null;
    }
    const [ratioWidth, ratioHeight] = aspect.split(':').map(Number);
    return ratioWidth > 0 && ratioHeight > 0 ? ratioWidth / ratioHeight : null;
  }

  function roundPct(value: number) {
    return String(Math.round(value * 1000) / 1000);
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

  function imagePoint(event: ReactPointerEvent<HTMLDivElement>) {
    const rect = imageBoxRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: clamp((event.clientX - rect.left) / Math.max(1, rect.width) * 100),
      y: clamp((event.clientY - rect.top) / Math.max(1, rect.height) * 100),
    };
  }

  function startCrop(event: ReactPointerEvent<HTMLDivElement>) {
    if (!cropEnabled || cropMode === 'numeric') return;
    if (event.button !== 0) return;
    event.preventDefault();
    const stage = event.currentTarget;
    const point = imagePoint(event);
    const current = clamp(Number(crop.x) || 0);
    const currentY = clamp(Number(crop.y) || 0);
    const currentWidth = clamp(Number(crop.width) || 1, 1);
    const currentHeight = clamp(Number(crop.height) || 1, 1);
    const handleElement = (event.target as HTMLElement).closest<HTMLElement>('[data-crop-resize]');
    const handleKind = handleElement?.getAttribute('data-crop-resize') as CropResizeKind | null;
    if (handleKind) {
      cropDrag.current = {
        mode: 'resize',
        kind: handleKind,
        pointerX: point.x,
        pointerY: point.y,
        cropX: current,
        cropY: currentY,
        width: Math.min(currentWidth, 100 - current),
        height: Math.min(currentHeight, 100 - currentY),
      };
      stage.setPointerCapture(event.pointerId);
      return;
    }
    const inside = Boolean((event.target as HTMLElement).closest('[data-crop-handle]')) || (
      point.x >= current && point.y >= currentY && point.x <= current + currentWidth && point.y <= currentY + currentHeight
    );
    cropDrag.current = {
      mode: inside ? 'move' : 'draw',
      pointerX: point.x,
      pointerY: point.y,
      cropX: current,
      cropY: currentY,
      width: Math.min(currentWidth, 100 - current),
      height: Math.min(currentHeight, 100 - currentY),
    };
    stage.setPointerCapture(event.pointerId);
    if (inside) return;
    setCrop({ x: String(point.x), y: String(point.y), width: '0', height: '0' });
  }

  function autoScrollCrop(event: ReactPointerEvent<HTMLDivElement>) {
    const view = event.currentTarget.ownerDocument.defaultView;
    if (!view) return;
    const margin = 64;
    let left = 0;
    let top = 0;
    if (event.clientX < margin) left = -Math.ceil((margin - event.clientX) / 3);
    else if (event.clientX > view.innerWidth - margin) left = Math.ceil((event.clientX - view.innerWidth + margin) / 3);
    if (event.clientY < margin) top = -Math.ceil((margin - event.clientY) / 3);
    else if (event.clientY > view.innerHeight - margin) top = Math.ceil((event.clientY - view.innerHeight + margin) / 3);
    if (left || top) {
      const root = view.document.documentElement;
      const previousScrollBehavior = root.style.scrollBehavior;
      root.style.scrollBehavior = 'auto';
      try { view.scrollBy({ left, top, behavior: 'auto' }); }
      finally { root.style.scrollBehavior = previousScrollBehavior; }
    }
  }

  function moveCrop(event: ReactPointerEvent<HTMLDivElement>, final = false) {
    const start = cropDrag.current;
    if (!start) return;
    autoScrollCrop(event);
    const rect = imageBoxRef.current?.getBoundingClientRect();
    if (!rect) return;
    const pointerX = clamp((event.clientX - rect.left) / Math.max(1, rect.width) * 100);
    const pointerY = clamp((event.clientY - rect.top) / Math.max(1, rect.height) * 100);
    if (start.mode === 'move') {
      const deltaX = pointerX - start.pointerX;
      const deltaY = pointerY - start.pointerY;
      const width = start.width;
      const height = start.height;
      setCrop({
        x: String(clamp(start.cropX + deltaX, 0, 100 - width)),
        y: String(clamp(start.cropY + deltaY, 0, 100 - height)),
        width: String(width), height: String(height),
      });
      return;
    }
    if (start.mode === 'resize' && start.kind) {
      const ratio = aspectRatioNumber();
      const box = resizeCropBox(
        { x: start.cropX, y: start.cropY, width: start.width, height: start.height },
        start.kind,
        pointerX - start.pointerX,
        pointerY - start.pointerY,
        {
          aspect: ratio && imageDims ? { ratio, sourceWidth: imageDims.width, sourceHeight: imageDims.height } : null,
        },
      );
      setCrop({ x: roundPct(box.x), y: roundPct(box.y), width: roundPct(box.width), height: roundPct(box.height) });
      return;
    }
    const width = final ? Math.max(1, Math.abs(pointerX - start.pointerX)) : Math.abs(pointerX - start.pointerX);
    const height = final ? Math.max(1, Math.abs(pointerY - start.pointerY)) : Math.abs(pointerY - start.pointerY);
    const x = Math.min(Math.min(start.pointerX, pointerX), 100 - width);
    const y = Math.min(Math.min(start.pointerY, pointerY), 100 - height);
    setCrop({ x: String(x), y: String(y), width: String(width), height: String(height) });
  }

  function endCrop(event: ReactPointerEvent<HTMLDivElement>) {
    if (!cropDrag.current) return;
    moveCrop(event, true);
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
      {previewUrl ? interactiveCrop ? <div className={`preview-wrap image-edit-preview crop-active ${cropMode === 'highlight' ? 'crop-highlight' : ''}`}>
        <div className="field preview-size-field"><label htmlFor="image-preview-size">Preview size</label><input id="image-preview-size" type="range" min="40" max="100" value={previewZoom} onChange={(event) => setPreviewZoom(Number(event.target.value))} /><small>{previewZoom}% · crop percentages stay unchanged</small></div>
        <div
          className="image-edit-stage"
          ref={imageBoxRef}
          style={{ width: `${previewZoom}%` }}
          onPointerDown={startCrop}
          onPointerMove={moveCrop}
          onPointerUp={endCrop}
          onPointerCancel={endCrop}
          onLostPointerCapture={() => { cropDrag.current = null; }}
        >
          <img src={previewUrl} alt="Selected upload preview" style={previewStyle} draggable={false} onLoad={(event) => setImageDims({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })} />
          <div className="crop-selection" style={{ left: `${crop.x}%`, top: `${crop.y}%`, width: `${crop.width}%`, height: `${crop.height}%` }} aria-label="Drag inside to move the crop box; drag an edge or corner handle to resize; drag outside to draw a new box">
            {cropResizeHandles.map((handle) => <span
              key={handle.id}
              className={`crop-handle crop-handle-${handle.id}`}
              data-crop-resize={handle.id}
              aria-label={handle.label}
            />)}
            <span className="crop-move-handle" data-crop-handle aria-hidden="true" />
          </div>
        </div>
      </div> : <div
        className={`preview-wrap image-edit-preview ${rotationEnabled ? 'rotation-active' : ''}`}
        onPointerDown={rotationEnabled ? startRotation : undefined}
        onPointerMove={rotationEnabled ? moveRotation : undefined}
        onPointerUp={rotationEnabled ? endRotation : undefined}
        onPointerCancel={rotationEnabled ? endRotation : undefined}
      >
        <img src={previewUrl} alt="Selected upload preview" style={previewStyle} />
      </div> : <div className="preview-wrap"><div className="preview-placeholder">Your image preview will appear here.</div></div>}
      {interactiveCrop ? <p className="small muted">Drag inside the box to move it, drag an edge or corner handle to resize it, or drag outside to draw a new box. {cropMode === 'highlight' ? 'The area outside the box is highlighted.' : 'The selected box will be cropped.'} {aspect !== 'free' ? 'Resizing keeps the selected aspect ratio.' : ''} Numeric fields remain available for precise adjustments.</p> : null}
      {rotationEnabled ? <p className="small muted">The preview rotates live. Drag around the image or enter a custom angle; the downloaded canvas uses the same angle.</p> : null}
      {resultUrl && mode !== 'batch' ? <div className="result-image-preview"><h3>Processed image</h3><img src={resultUrl} alt="Processed result preview" /></div> : null}
      {result ? <div className="notice notice-success" style={{ marginTop: 16 }}><strong>Ready to download</strong><p className="small">{resultMeta} · {formatBytes(result.size)} · {result.type}</p></div> : <p className="small muted">Process the image to see its output.</p>}<div className="divider" /><p className="small muted">Batch outputs are packaged in a ZIP. Review crop, rotation, dimensions, and usage rights before sharing.</p>
    </section>
  </div>;
}
