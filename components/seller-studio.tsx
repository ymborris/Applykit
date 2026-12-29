'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { downloadBlob, formatBytes } from '@/lib/image';
import { createListingPack, createMockupScene, type ListingFormat } from '@/lib/seller-studio';

export function SellerStudio() {
  const [tab, setTab] = useState<'listing' | 'mockup'>('listing');
  const [files, setFiles] = useState<File[]>([]);
  const [width, setWidth] = useState('1000');
  const [height, setHeight] = useState('1000');
  const [format, setFormat] = useState<ListingFormat>('image/jpeg');
  const [quality, setQuality] = useState('85');
  const [fit, setFit] = useState<'contain' | 'cover'>('contain');
  const [backgroundColor, setBackgroundColor] = useState('#ffffff');
  const [background, setBackground] = useState<File | null>(null);
  const [product, setProduct] = useState<File | null>(null);
  const [productScale, setProductScale] = useState('70');
  const [result, setResult] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (!result || tab !== 'mockup') { setPreviewUrl(''); return; }
    const url = URL.createObjectURL(result);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [result, tab]);

  function chooseFiles(selected: FileList | null) {
    const next = Array.from(selected ?? []);
    if (next.length > 20) { setError('Choose up to 20 product images at a time.'); return; }
    if (next.some((file) => !file.type.startsWith('image/'))) { setError('Choose image files only.'); return; }
    setFiles(next); setResult(null); setError(''); setNotice('');
  }

  function chooseSceneFile(kind: 'background' | 'product', selected: File | undefined) {
    if (selected && !selected.type.startsWith('image/')) { setError('Choose image files for the mockup scene.'); return; }
    if (kind === 'background') setBackground(selected ?? null); else setProduct(selected ?? null);
    setResult(null); setError(''); setNotice('');
  }

  async function createListing() {
    setBusy(true); setError(''); setNotice(''); setResult(null);
    try {
      const blob = await createListingPack(files, {
        width: Number(width), height: Number(height), format, quality: Number(quality), fit, backgroundColor,
      });
      setResult(blob); setNotice(`Listing pack created with ${files.length} exact-size image${files.length === 1 ? '' : 's'}.`);
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'The listing pack could not be created.'); }
    finally { setBusy(false); }
  }

  async function createScene() {
    if (!background || !product) { setError('Choose both a scene background and a product image.'); return; }
    setBusy(true); setError(''); setNotice(''); setResult(null);
    try {
      const blob = await createMockupScene(background, product, {
        width: Number(width), height: Number(height), format, quality: Number(quality), productScale: Number(productScale) / 100,
      });
      setResult(blob); setNotice('Mockup scene created locally.');
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'The mockup scene could not be created.'); }
    finally { setBusy(false); }
  }

  function save() {
    if (!result) return;
    if (tab === 'listing') downloadBlob(result, 'applykit-listing-pack.zip');
    else downloadBlob(result, `applykit-mockup.${result.type === 'image/png' ? 'png' : result.type === 'image/webp' ? 'webp' : 'jpg'}`);
  }

  return (
    <div>
      <div className="notice notice-warning" style={{ marginBottom: 20 }}><strong>Model gate remains</strong><p className="small">Automatic background removal is not enabled because no model has passed the license and quality spike. The tools below use only your own images and do not simulate removal or AI listing copy. <Link href="/background-remover">Background Remover status</Link> · <Link href="/brand-kit">Brand Kit</Link></p></div>
      <div className="tool-tabs"><button className={`button button-small ${tab === 'listing' ? 'button-primary' : 'button-secondary'}`} type="button" onClick={() => { setTab('listing'); setResult(null); setError(''); }}>Listing pack</button><button className={`button button-small ${tab === 'mockup' ? 'button-primary' : 'button-secondary'}`} type="button" onClick={() => { setTab('mockup'); setResult(null); setError(''); }}>Mockup scene</button></div>
      {tab === 'listing' ? <div className="grid-2">
        <section className="card">
          <h2>Batch listing images</h2>
          <p className="small">Resize and encode up to 20 product images locally. Every output has the exact dimensions you choose.</p>
          <label className="upload-zone"><strong>{files.length ? `${files.length} image${files.length === 1 ? '' : 's'} selected` : 'Choose product images'}</strong><span>JPG, PNG, WebP, or another browser-supported image</span><input type="file" accept="image/*" multiple onChange={(event) => chooseFiles(event.target.files)} /></label>
          <div className="form-row" style={{ marginTop: 16 }}><div className="field"><label htmlFor="listing-width">Width (px)</label><input id="listing-width" type="number" min="1" max="4000" value={width} onChange={(event) => setWidth(event.target.value)} /></div><div className="field"><label htmlFor="listing-height">Height (px)</label><input id="listing-height" type="number" min="1" max="4000" value={height} onChange={(event) => setHeight(event.target.value)} /></div></div>
          <div className="form-row"><div className="field"><label htmlFor="listing-format">Format</label><select id="listing-format" value={format} onChange={(event) => setFormat(event.target.value as ListingFormat)}><option value="image/jpeg">JPG</option><option value="image/png">PNG</option><option value="image/webp">WebP</option></select></div><div className="field"><label htmlFor="listing-quality">Quality</label><input id="listing-quality" type="number" min="35" max="100" value={quality} onChange={(event) => setQuality(event.target.value)} /></div></div>
          <div className="form-row"><div className="field"><label htmlFor="listing-fit">Fit</label><select id="listing-fit" value={fit} onChange={(event) => setFit(event.target.value as 'contain' | 'cover')}><option value="contain">Contain (no crop)</option><option value="cover">Cover (crop to fill)</option></select></div><div className="field"><label htmlFor="listing-background">Background color</label><input id="listing-background" type="color" value={/^#[0-9a-f]{6}$/i.test(backgroundColor) ? backgroundColor : '#ffffff'} onChange={(event) => { setBackgroundColor(event.target.value); setError(''); }} /></div></div>
          <div className="field"><label htmlFor="listing-background-hex">Background hex value</label><input id="listing-background-hex" value={backgroundColor} onChange={(event) => { setBackgroundColor(event.target.value.trim()); setError(''); }} placeholder="#ffffff" /><small>Use a six-digit hex value such as #ffffff. The picker and text field stay synchronized.</small></div>
          {error ? <div className="notice notice-error" role="alert">{error}</div> : null}{notice ? <div className="notice notice-success" role="status">{notice}</div> : null}
          <div className="form-actions"><button className="button button-primary" type="button" onClick={createListing} disabled={!files.length || busy}>{busy ? 'Creating ZIP…' : 'Create listing ZIP'}</button><button className="button button-secondary" type="button" onClick={save} disabled={!result}>Download ZIP</button></div>
        </section>
        <section className="card"><h2>Listing pack contents</h2><ul className="file-list"><li><span>images/</span><span>Exact-size outputs</span></li><li><span>manifest.json</span><span>Dimensions and file metadata</span></li><li><span>README.txt</span><span>Review and licensing notes</span></li></ul><div className="notice"><strong>No hidden processing</strong><p className="small">No background removal, stock imagery, AI title generation, or server upload is used. Confirm that you have permission to use every image.</p></div>{result ? <div className="notice notice-success" style={{ marginTop: 16 }}><strong>Ready</strong><p className="small">{formatBytes(result.size)} · {result.type}</p></div> : null}</section>
      </div> : <div className="grid-2">
        <section className="card"><h2>User-owned mockup scene</h2><p className="small">Place a product image over a background you own or are licensed to use. The product is not automatically cut out.</p><div className="field"><label htmlFor="scene-background">Scene background</label><input id="scene-background" type="file" accept="image/*" onChange={(event) => chooseSceneFile('background', event.target.files?.[0])} />{background ? <small>{background.name} · {formatBytes(background.size)}</small> : null}</div><div className="field"><label htmlFor="scene-product">Product image</label><input id="scene-product" type="file" accept="image/*" onChange={(event) => chooseSceneFile('product', event.target.files?.[0])} />{product ? <small>{product.name} · {formatBytes(product.size)}</small> : null}</div><div className="form-row"><div className="field"><label htmlFor="scene-width">Width (px)</label><input id="scene-width" type="number" min="1" max="4000" value={width} onChange={(event) => setWidth(event.target.value)} /></div><div className="field"><label htmlFor="scene-height">Height (px)</label><input id="scene-height" type="number" min="1" max="4000" value={height} onChange={(event) => setHeight(event.target.value)} /></div></div><div className="form-row"><div className="field"><label htmlFor="scene-scale">Product scale: {productScale}%</label><input id="scene-scale" type="range" min="10" max="100" value={productScale} onChange={(event) => setProductScale(event.target.value)} /></div><div className="field"><label htmlFor="scene-format">Format</label><select id="scene-format" value={format} onChange={(event) => setFormat(event.target.value as ListingFormat)}><option value="image/jpeg">JPG</option><option value="image/png">PNG</option><option value="image/webp">WebP</option></select></div></div>{error ? <div className="notice notice-error" role="alert">{error}</div> : null}{notice ? <div className="notice notice-success" role="status">{notice}</div> : null}<div className="form-actions"><button className="button button-primary" type="button" onClick={createScene} disabled={!background || !product || busy}>{busy ? 'Creating scene…' : 'Create mockup'}</button><button className="button button-secondary" type="button" onClick={save} disabled={!result}>Download image</button></div></section>
        <section className="card"><h2>Scene preview</h2>{previewUrl ? <div className="preview-wrap"><img src={previewUrl} alt="Generated mockup scene preview" /></div> : <div className="preview-wrap"><div className="preview-placeholder">Your local mockup preview will appear here.</div></div>}<div className="notice notice-primary" style={{ marginTop: 16 }}><strong>Review before publishing</strong><p className="small">Check the scene, product edges, colors, dimensions, and your rights to both images. ApplyKit does not claim marketplace compliance.</p></div></section>
      </div>}
    </div>
  );
}
