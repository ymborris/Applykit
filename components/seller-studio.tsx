'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { formatBytes } from '@/lib/image';
import { PaidExportButton } from '@/components/paid-export-button';
import { SellerResearch } from '@/components/seller-research';
import { SellerAdditions, type SellerAdditionTab } from '@/components/seller-additions';
import { SellerAiTools } from '@/components/seller-ai';
import { ZipImagePreview } from '@/components/zip-image-preview';
import {
  createListingImages,
  createListingPackFromImages,
  createMockupScene,
  type ListingFormat,
  type ListingOptions,
} from '@/lib/seller-studio';

type SellerTab = 'niche' | 'keywords' | 'listing' | 'mockup' | 'ai' | SellerAdditionTab;
type StudioResult = {
  blob: Blob;
  imageCount: number;
  revision: string;
  kind: 'listing' | 'mockup';
};

function SellerPaidDownload({ result }: { result: StudioResult }) {
  const listing = result.kind === 'listing';
  const extension = result.blob.type === 'image/png' ? 'png' : result.blob.type === 'image/webp' ? 'webp' : 'jpg';
  return <PaidExportButton
    tool="seller-pack"
    confirmBeforeCharge
    unitCount={listing ? result.imageCount : 1}
    label={listing
      ? `Download listing pack — 1 credit, Seller Pro, or email access (${result.imageCount} image${result.imageCount === 1 ? '' : 's'})`
      : 'Download mockup — 1 credit, Seller Pro, or email access'}
    busyLabel="Authorizing Seller pack…"
    revision={result.revision}
    getOutput={async () => ({
      blob: result.blob,
      filename: listing ? 'applykit-listing-pack.zip' : `applykit-mockup.${extension}`,
    })}
  />;
}

export function SellerStudio() {
  const [tab, setTab] = useState<SellerTab>('niche');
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
  const [result, setResult] = useState<StudioResult | null>(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [researchPrefill, setResearchPrefill] = useState<{ keyword?: string; themes?: string }>({});
  const [mockupIdea, setMockupIdea] = useState('');
  const searchParams = useSearchParams();
  const queryString = searchParams.toString();

  useEffect(() => {
    const params = new URLSearchParams(queryString);
    const requestedTab = params.get('tab');
    if (['niche', 'keywords', 'listing', 'mockup', 'ai', 'fees', 'audit', 'reviews', 'experiments'].includes(requestedTab ?? '')) setTab(requestedTab as SellerTab);
    setResearchPrefill({ keyword: params.get('keyword') ?? undefined, themes: params.get('themes') ?? undefined });
    setMockupIdea(params.get('idea') ?? '');
  }, [queryString]);

  useEffect(() => {
    if (!result || result.kind !== 'mockup' || tab !== 'mockup') { setPreviewUrl(''); return; }
    const url = URL.createObjectURL(result.blob);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [result, tab]);

  function changeTab(next: SellerTab) {
    setTab(next);
    setResult(null);
    setError('');
    setNotice('');
  }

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

  function listingOptions(): ListingOptions {
    return {
      width: Number(width), height: Number(height), format, quality: Number(quality), fit, backgroundColor,
    };
  }

  async function createListing() {
    setBusy(true); setError(''); setNotice(''); setResult(null);
    try {
      const options = listingOptions();
      const images = await createListingImages(files, options);
      const blob = await createListingPackFromImages(images, options);
      const revision = JSON.stringify([
        files.map((file) => [file.name, file.size, file.type]), options,
      ]);
      setResult({ blob, imageCount: images.length, revision, kind: 'listing' });
      setNotice(`Listing preview created with ${images.length} exact-size image${images.length === 1 ? '' : 's'}. Download requires one pack authorization.`);
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'The listing pack could not be created.'); }
    finally { setBusy(false); }
  }

  async function createScene() {
    if (!background || !product) { setError('Choose both a scene background and a product image.'); return; }
    setBusy(true); setError(''); setNotice(''); setResult(null);
    try {
      const options = {
        width: Number(width), height: Number(height), format, quality: Number(quality), productScale: Number(productScale) / 100,
      };
      const blob = await createMockupScene(background, product, options);
      const revision = JSON.stringify([
        mockupIdea, [background.name, background.size, background.type],
        [product.name, product.size, product.type], options,
      ]);
      setResult({ blob, imageCount: 1, revision, kind: 'mockup' });
      setNotice('Mockup preview created locally. Download requires one pack authorization.');
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'The mockup scene could not be created.'); }
    finally { setBusy(false); }
  }

  const tabs: Array<{ id: SellerTab; label: string }> = [
    { id: 'niche', label: 'Niche Finder' },
    { id: 'keywords', label: 'Seller Keyword Research' },
    { id: 'listing', label: 'Listing pack' },
    { id: 'mockup', label: 'Mockup scene' },
    { id: 'fees', label: 'Fee calculator' },
    { id: 'audit', label: 'Listing audit' },
    { id: 'reviews', label: 'Review insights' },
    { id: 'experiments', label: 'A/B tracker' },
    { id: 'ai', label: 'AI assists' },
  ];

  return (
    <div>
      <div className="notice notice-primary" style={{ marginBottom: 20 }}><strong>Local seller tools</strong><p className="small">Research curated niches and create listing images or mockups from images you own or are licensed to use. <Link href="/background-remover">Background Remover</Link> · <Link href="/brand-kit">Brand Kit</Link></p></div>
      <div className="tool-tabs">{tabs.map((item) => <button key={item.id} className={`button button-small ${tab === item.id ? 'button-primary' : 'button-secondary'}`} type="button" onClick={() => changeTab(item.id)}>{item.label}</button>)}</div>
      {tab === 'niche' || tab === 'keywords' ? <SellerResearch tab={tab} onTabChange={changeTab} showTabs={false} initialKeyword={researchPrefill.keyword} initialThemes={researchPrefill.themes} /> : null}
      {tab === 'listing' ? <div className="grid-2">
        <section className="card">
          <h2>Batch listing images</h2>
          <p className="small">Resize and encode up to 20 product images locally. Every output has the exact dimensions you choose. The full pack costs one credit per pack, not one credit per image. Seller Pro or an owner-created email-access grant can cover it.</p>
          <label className="upload-zone"><strong>{files.length ? `${files.length} image${files.length === 1 ? '' : 's'} selected` : 'Choose product images'}</strong><span>JPG, PNG, WebP, or another browser-supported image</span><input type="file" accept="image/*" multiple onChange={(event) => chooseFiles(event.target.files)} /></label>
          <div className="form-row" style={{ marginTop: 16 }}><div className="field"><label htmlFor="listing-width">Width (px)</label><input id="listing-width" type="number" min="1" max="4000" value={width} onChange={(event) => setWidth(event.target.value)} /></div><div className="field"><label htmlFor="listing-height">Height (px)</label><input id="listing-height" type="number" min="1" max="4000" value={height} onChange={(event) => setHeight(event.target.value)} /></div></div>
          <div className="form-row"><div className="field"><label htmlFor="listing-format">Format</label><select id="listing-format" value={format} onChange={(event) => setFormat(event.target.value as ListingFormat)}><option value="image/jpeg">JPG</option><option value="image/png">PNG</option><option value="image/webp">WebP</option></select></div><div className="field"><label htmlFor="listing-quality">Quality</label><input id="listing-quality" type="number" min="35" max="100" value={quality} onChange={(event) => setQuality(event.target.value)} /></div></div>
          <div className="form-row"><div className="field"><label htmlFor="listing-fit">Fit</label><select id="listing-fit" value={fit} onChange={(event) => setFit(event.target.value as 'contain' | 'cover')}><option value="contain">Contain (no crop)</option><option value="cover">Cover (crop to fill)</option></select></div><div className="field"><label htmlFor="listing-background">Background color</label><input id="listing-background" type="color" value={/^#[0-9a-f]{6}$/i.test(backgroundColor) ? backgroundColor : '#ffffff'} onChange={(event) => { setBackgroundColor(event.target.value); setError(''); }} /></div></div>
          <div className="field"><label htmlFor="listing-background-hex">Background hex value</label><input id="listing-background-hex" value={backgroundColor} onChange={(event) => { setBackgroundColor(event.target.value.trim()); setError(''); }} placeholder="#ffffff" /><small>Use a six-digit hex value such as #ffffff. The picker and text field stay synchronized.</small></div>
          {error ? <div className="notice notice-error" role="alert">{error}</div> : null}{notice ? <div className="notice notice-success" role="status">{notice}</div> : null}
          <div className="form-actions"><button className="button button-primary" type="button" onClick={createListing} disabled={!files.length || busy}>{busy ? 'Creating ZIP…' : 'Create listing preview'}</button>{result?.kind === 'listing' ? <SellerPaidDownload result={result} /> : null}</div>
        </section>
        <section className="card"><h2>Listing pack contents</h2><ul className="file-list"><li><span>images/</span><span>Exact-size outputs</span></li><li><span>manifest.json</span><span>Dimensions and file metadata</span></li><li><span>README.txt</span><span>Review and licensing notes</span></li></ul><div className="notice"><strong>No hidden processing</strong><p className="small">No stock imagery, AI title generation, or server upload is used. Confirm that you have permission to use every image.</p></div>{result?.kind === 'listing' ? <><div className="notice notice-success" style={{ marginTop: 16 }}><strong>Preview ready</strong><p className="small">{result.imageCount} image{result.imageCount === 1 ? '' : 's'} · {formatBytes(result.blob.size)} · {result.blob.type}</p></div><ZipImagePreview blob={result.blob} label="Listing output" /></> : null}</section>
      </div> : null}
      {tab === 'mockup' ? <div className="grid-2">
        <section className="card"><h2>User-owned mockup scene</h2><p className="small">Place a product image over a background you own or are licensed to use. The product is not automatically cut out.</p><div className="field"><label htmlFor="scene-idea">Product / niche idea</label><input id="scene-idea" value={mockupIdea} onChange={(event) => { setMockupIdea(event.target.value); setResult(null); }} placeholder="Prefilled from a Niche Finder product idea" /></div><div className="field"><label htmlFor="scene-background">Scene background</label><input id="scene-background" type="file" accept="image/*" onChange={(event) => chooseSceneFile('background', event.target.files?.[0])} />{background ? <small>{background.name} · {formatBytes(background.size)}</small> : null}</div><div className="field"><label htmlFor="scene-product">Product image</label><input id="scene-product" type="file" accept="image/*" onChange={(event) => chooseSceneFile('product', event.target.files?.[0])} />{product ? <small>{product.name} · {formatBytes(product.size)}</small> : null}</div><div className="form-row"><div className="field"><label htmlFor="scene-width">Width (px)</label><input id="scene-width" type="number" min="1" max="4000" value={width} onChange={(event) => setWidth(event.target.value)} /></div><div className="field"><label htmlFor="scene-height">Height (px)</label><input id="scene-height" type="number" min="1" max="4000" value={height} onChange={(event) => setHeight(event.target.value)} /></div></div><div className="form-row"><div className="field"><label htmlFor="scene-scale">Product scale: {productScale}%</label><input id="scene-scale" type="range" min="10" max="100" value={productScale} onChange={(event) => setProductScale(event.target.value)} /></div><div className="field"><label htmlFor="scene-format">Format</label><select id="scene-format" value={format} onChange={(event) => setFormat(event.target.value as ListingFormat)}><option value="image/jpeg">JPG</option><option value="image/png">PNG</option><option value="image/webp">WebP</option></select></div></div>{error ? <div className="notice notice-error" role="alert">{error}</div> : null}{notice ? <div className="notice notice-success" role="status">{notice}</div> : null}<div className="form-actions"><button className="button button-primary" type="button" onClick={createScene} disabled={!background || !product || busy}>{busy ? 'Creating scene…' : 'Create mockup preview'}</button>{result?.kind === 'mockup' ? <SellerPaidDownload result={result} /> : null}</div></section>
        <section className="card"><h2>Scene preview</h2>{previewUrl ? <div className="preview-wrap"><img src={previewUrl} alt="Generated mockup scene preview" /></div> : <div className="preview-wrap"><div className="preview-placeholder">Your local mockup preview will appear here.</div></div>}<div className="notice notice-primary" style={{ marginTop: 16 }}><strong>Review before publishing</strong><p className="small">Check the scene, product edges, colors, dimensions, and your rights to both images. ApplyKit does not claim marketplace compliance.</p></div></section>
      </div> : null}
      {['fees', 'audit', 'reviews', 'experiments'].includes(tab) ? <SellerAdditions tab={tab as SellerAdditionTab} /> : null}
      {tab === 'ai' ? <SellerAiTools /> : null}
    </div>
  );
}
