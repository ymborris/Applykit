'use client';

import { useEffect, useState } from 'react';
import {
  canvasToBlob,
  closeImageSource,
  downloadBlob,
  extensionForMime,
  formatBytes,
  imageHeight,
  imageWidth,
  loadImageFile,
  drawSource,
} from '@/lib/image';
import { fileNameWithoutExtension as baseName } from '@/lib/format';

export type ImageToolMode = 'convert' | 'resize' | 'compress';

type Dimensions = { width: number; height: number };
type Result = {
  blob: Blob;
  dimensions: Dimensions;
  note?: string;
};

const titles: Record<ImageToolMode, string> = {
  convert: 'Convert an image',
  resize: 'Resize an image',
  compress: 'Compress an image',
};

export function ImageTool({ mode }: { mode: ImageToolMode }) {
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [original, setOriginal] = useState<Dimensions | null>(null);
  const [width, setWidth] = useState('');
  const [height, setHeight] = useState('');
  const [maintainAspect, setMaintainAspect] = useState(true);
  const [format, setFormat] = useState('image/jpeg');
  const [quality, setQuality] = useState(82);
  const [targetKb, setTargetKb] = useState('');
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!file) {
      setPreviewUrl('');
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  async function chooseFile(selected: File | undefined) {
    if (!selected) return;
    setError('');
    setResult(null);
    setFile(selected);
    try {
      const source = await loadImageFile(selected);
      try {
        const dimensions = { width: imageWidth(source), height: imageHeight(source) };
        setOriginal(dimensions);
        setWidth(String(dimensions.width));
        setHeight(String(dimensions.height));
        setFormat(selected.type === 'image/png' ? 'image/png' : 'image/jpeg');
      } finally {
        closeImageSource(source);
      }
    } catch {
      setError('This image could not be read. Try a JPG, PNG, WebP, or other browser-supported image.');
      setOriginal(null);
    }
  }

  function updateWidth(value: string) {
    setWidth(value);
    if (mode === 'resize' && maintainAspect && original) {
      const nextWidth = Number(value);
      if (nextWidth > 0) setHeight(String(Math.max(1, Math.round(nextWidth * original.height / original.width))));
    }
  }

  function updateHeight(value: string) {
    setHeight(value);
    if (mode === 'resize' && maintainAspect && original) {
      const nextHeight = Number(value);
      if (nextHeight > 0) setWidth(String(Math.max(1, Math.round(nextHeight * original.width / original.height))));
    }
  }

  async function processImage() {
    if (!file || !original) {
      setError('Choose a readable image first.');
      return;
    }
    setBusy(true);
    setError('');
    setResult(null);
    let source: Awaited<ReturnType<typeof loadImageFile>> | null = null;
    try {
      source = await loadImageFile(file);
      let outputWidth = original.width;
      let outputHeight = original.height;
      if (mode === 'resize') {
        outputWidth = Number(width);
        outputHeight = Number(height);
        if (!Number.isFinite(outputWidth) || !Number.isFinite(outputHeight) || outputWidth < 1 || outputHeight < 1) {
          throw new Error('Enter valid width and height values.');
        }
        if (outputWidth > 10000 || outputHeight > 10000) throw new Error('Keep each dimension at or below 10,000 pixels.');
        if (maintainAspect) outputHeight = Math.max(1, Math.round(outputWidth * original.height / original.width));
      }

      if (mode === 'compress') {
        const targetBytes = targetKb ? Number(targetKb) * 1024 : 0;
        if (targetBytes && (!Number.isFinite(targetBytes) || targetBytes < 1024)) throw new Error('Enter a target size of at least 1 KB.');
        let blob: Blob | null = null;
        let scaled = false;
        for (let attempt = 0; attempt < 8; attempt += 1) {
          const canvas = drawSource(source, outputWidth, outputHeight);
          blob = await canvasToBlob(canvas, 'image/jpeg', quality / 100);
          if (!targetBytes || blob.size <= targetBytes || attempt === 7) break;
          outputWidth = Math.max(1, Math.round(outputWidth * 0.85));
          outputHeight = Math.max(1, Math.round(outputHeight * 0.85));
          scaled = true;
        }
        if (!blob) throw new Error('The browser could not encode this image.');
        const note = targetBytes && blob.size > targetBytes
          ? `The ${formatBytes(targetBytes)} target was not reached. The final file is ${formatBytes(blob.size)}.`
          : scaled ? 'Dimensions were reduced locally to approach the target size.' : undefined;
        setResult({ blob, dimensions: { width: outputWidth, height: outputHeight }, note });
        return;
      }

      const canvas = drawSource(source, outputWidth, outputHeight);
      const blob = await canvasToBlob(canvas, format, mode === 'convert' ? quality / 100 : undefined);
      const note = blob.type !== format ? `This browser encoded ${blob.type} instead of ${format}.` : undefined;
      setResult({ blob, dimensions: { width: outputWidth, height: outputHeight }, note });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The image could not be processed.');
    } finally {
      if (source) closeImageSource(source);
      setBusy(false);
    }
  }

  function saveResult() {
    if (!result || !file) return;
    const suffix = mode === 'convert' ? 'converted' : mode === 'resize' ? 'resized' : 'compressed';
    const extension = extensionForMime(result.blob.type);
    downloadBlob(result.blob, `${baseName(file.name)}-${suffix}.${extension}`);
  }

  return (
    <div className="grid-2">
      <section className="card">
        <h2>1. Choose an image</h2>
        <p className="small">Your image stays in this browser. Nothing is uploaded for processing.</p>
        <label className="upload-zone">
          <strong>{file ? 'Choose a different image' : 'Choose an image'}</strong>
          <span>JPG, PNG, WebP, or another browser-supported format</span>
          <input type="file" accept="image/*" onChange={(event) => chooseFile(event.target.files?.[0])} />
        </label>
        {file ? <div className="output-meta"><span><strong>{file.name}</strong></span><span>{formatBytes(file.size)}</span></div> : null}
        {error ? <div className="notice notice-error" role="alert">{error}</div> : null}

        {mode === 'convert' ? (
          <div className="field">
            <label htmlFor="image-format">Output format</label>
            <select id="image-format" value={format} onChange={(event) => setFormat(event.target.value)}>
              <option value="image/jpeg">JPG</option>
              <option value="image/png">PNG</option>
              <option value="image/webp">WebP</option>
              <option value="image/avif">AVIF (browser support required)</option>
            </select>
            <small>If the browser cannot encode a format, ApplyKit will report the actual output.</small>
          </div>
        ) : null}

        {mode === 'resize' ? (
          <>
            <div className="form-row">
              <div className="field"><label htmlFor="resize-width">Width (px)</label><input id="resize-width" type="number" min="1" max="10000" value={width} onChange={(event) => updateWidth(event.target.value)} /></div>
              <div className="field"><label htmlFor="resize-height">Height (px)</label><input id="resize-height" type="number" min="1" max="10000" value={height} onChange={(event) => updateHeight(event.target.value)} /></div>
            </div>
            <label className="checkbox-row"><input type="checkbox" checked={maintainAspect} onChange={(event) => setMaintainAspect(event.target.checked)} /> Maintain original aspect ratio</label>
            <div className="field" style={{ marginTop: 16 }}>
              <label htmlFor="resize-format">Output format</label>
              <select id="resize-format" value={format} onChange={(event) => setFormat(event.target.value)}>
                <option value="image/jpeg">JPG</option><option value="image/png">PNG</option><option value="image/webp">WebP</option>
              </select>
            </div>
          </>
        ) : null}

        {mode === 'compress' ? (
          <>
            <div className="field">
              <label htmlFor="image-quality">JPEG quality: {quality}%</label>
              <div className="range-row"><input id="image-quality" type="range" min="35" max="100" value={quality} onChange={(event) => setQuality(Number(event.target.value))} /><span className="range-value">{quality}%</span></div>
            </div>
            <div className="field"><label htmlFor="target-size">Target maximum size (KB, optional)</label><input id="target-size" type="number" min="1" value={targetKb} onChange={(event) => setTargetKb(event.target.value)} /><small>If needed, dimensions are reduced in small steps. The final size and any scaling are reported.</small></div>
          </>
        ) : null}

        <div className="form-actions">
          <button className="button button-primary" type="button" onClick={processImage} disabled={!file || busy}>{busy ? 'Processing…' : titles[mode]}</button>
          <button className="button button-secondary" type="button" onClick={saveResult} disabled={!result}>Download result</button>
        </div>
      </section>

      <section className="card">
        <h2>Preview &amp; result</h2>
        {previewUrl ? <div className="preview-wrap"><img src={previewUrl} alt="Selected upload preview" /></div> : <div className="preview-wrap"><div className="preview-placeholder">Your image preview will appear here.</div></div>}
        {original ? <div className="output-meta"><span>Original: <strong>{original.width} × {original.height} px</strong></span></div> : null}
        {result ? (
          <div className="notice notice-success">
            <strong>Ready to download</strong>
            <div className="output-meta"><span>{result.dimensions.width} × {result.dimensions.height} px</span><span>{formatBytes(result.blob.size)}</span><span>{result.blob.type}</span></div>
            {result.note ? <p className="small">{result.note}</p> : null}
          </div>
        ) : <p className="small muted">Process the image to see its output dimensions and file size.</p>}
      </section>
    </div>
  );
}
