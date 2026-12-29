'use client';

import { useEffect, useState } from 'react';
import { autoCropImage, removeSolidBackground } from '@/lib/image-edit';
import { downloadBlob, formatBytes } from '@/lib/image';
import { fileNameWithoutExtension } from '@/lib/format';

export function BackgroundRemoverTool() {
  const [file, setFile] = useState<File | null>(null);
  const [color, setColor] = useState('#ffffff');
  const [tolerance, setTolerance] = useState('32');
  const [previewUrl, setPreviewUrl] = useState('');
  const [result, setResult] = useState<Blob | null>(null);
  const [resultAction, setResultAction] = useState<'remove' | 'crop' | null>(null);
  const [resultUrl, setResultUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (!file) { setPreviewUrl(''); return; }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  useEffect(() => {
    if (!result) { setResultUrl(''); return; }
    const url = URL.createObjectURL(result);
    setResultUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [result]);

  function chooseFile(selected: File | undefined) {
    setError(''); setNotice(''); setResult(null); setResultAction(null);
    if (!selected) { setFile(null); return; }
    if (!selected.type.startsWith('image/')) { setFile(null); setError('Choose an image file.'); return; }
    setFile(selected);
  }

  async function process(kind: 'remove' | 'crop') {
    if (!file) return;
    setBusy(true); setError(''); setNotice(''); setResult(null); setResultAction(null);
    try {
      const output = kind === 'remove'
        ? await removeSolidBackground(file, color, Number(tolerance))
        : await autoCropImage(file, 'image/png', 0.92, Number(tolerance));
      setResult(output.blob); setResultAction(kind);
      setNotice(kind === 'remove'
        ? 'Solid-color background removed locally. Review the transparent edges before downloading.'
        : 'Uniform-border auto-crop completed locally. Review the crop before downloading.');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The image could not be processed.');
    } finally { setBusy(false); }
  }

  function save() {
    if (!result || !file) return;
    const suffix = resultAction === 'crop' ? 'auto-cropped' : 'background-removed';
    downloadBlob(result, `${fileNameWithoutExtension(file.name)}-${suffix}.png`);
  }

  return <div>
    <div className="notice notice-warning"><strong>AI background-removal gate remains</strong><p className="small">No automatic AI subject-removal model is approved. The controls below are deterministic, browser-local tools: auto-crop a uniform border or make a color you choose transparent. They do not upload your image or claim automatic subject detection.</p></div>
    <div className="grid-2" style={{ marginTop: 18 }}>
      <section className="card">
        <h2>Choose an image</h2>
        <label className="upload-zone"><strong>{file ? file.name : 'Choose an image'}</strong><span>JPG, PNG, WebP, or another browser-supported image</span><input type="file" accept="image/*" onChange={(event) => chooseFile(event.target.files?.[0])} /></label>
        {file ? <p className="small muted">{formatBytes(file.size)}</p> : null}
        <div className="form-row" style={{ marginTop: 16 }}><div className="field"><label htmlFor="background-color">Solid color to remove</label><input id="background-color" type="color" value={color} onChange={(event) => { setColor(event.target.value); setResult(null); }} /></div><div className="field"><label htmlFor="background-tolerance">Color tolerance</label><input id="background-tolerance" type="number" min="0" max="255" value={tolerance} onChange={(event) => setTolerance(event.target.value)} /><small>Lower values remove a more exact color match.</small></div></div>
        {error ? <div className="notice notice-error" role="alert">{error}</div> : null}
        {notice ? <div className="notice notice-success" role="status">{notice}</div> : null}
        <div className="form-actions"><button className="button button-primary" type="button" onClick={() => void process('remove')} disabled={!file || busy}>{busy ? 'Processing…' : 'Remove selected background color'}</button><button className="button button-secondary" type="button" onClick={() => void process('crop')} disabled={!file || busy}>Auto-crop uniform border</button><button className="button button-secondary" type="button" onClick={save} disabled={!result}>Download PNG</button></div>
      </section>
      <section className="card"><h2>Preview &amp; result</h2>
        <div className="grid-2"><div><h3>Original</h3>{previewUrl ? <div className="preview-wrap"><img src={previewUrl} alt="Original upload" /></div> : <div className="preview-wrap"><div className="preview-placeholder">Choose an image to preview it.</div></div>}</div><div><h3>Result</h3>{resultUrl ? <div className="preview-wrap checkerboard"><img src={resultUrl} alt="Processed background-removal result" /></div> : <div className="preview-wrap"><div className="preview-placeholder">Your processed result will appear here.</div></div>}</div></div>
        <p className="small muted">Solid-color removal works best on a relatively uniform background. Check edges, transparency, and usage rights before publishing.</p>
      </section>
    </div>
  </div>;
}
