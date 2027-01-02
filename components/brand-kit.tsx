'use client';

import { useEffect, useState } from 'react';
import { downloadBlob, formatBytes } from '@/lib/image';
import { PaidExportButton } from '@/components/paid-export-button';
import {
  brandAppIconSvg,
  brandChannelBannerSvg,
  brandEmailSignatureHtml,
  brandMarkSvg,
  brandProfileSvg,
  brandToCss,
  brandWatermarkSvg,
  createBrandKitZip,
  createExpandedBrandKitZip,
  defaultBrandProfile,
  parseBrandProfile,
  validateBrandProfile,
  type BrandProfile,
} from '@/lib/brand-kit';

const storageKey = 'applykit-brand-kit-v1';

function svgDataUri(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function PreviewTile({ title, caption, children }: { title: string; caption: string; children: React.ReactNode }) {
  return <figure className="brand-asset-preview"><h3>{title}</h3><div className="brand-preview-frame">{children}</div><small>{caption}</small></figure>;
}

export function BrandKit() {
  const [profile, setProfile] = useState<BrandProfile>(defaultBrandProfile);
  const [logo, setLogo] = useState<File | null>(null);
  const [logoUrl, setLogoUrl] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (!logo) { setLogoUrl(''); return; }
    const url = URL.createObjectURL(logo);
    setLogoUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [logo]);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(storageKey);
      if (saved) setProfile(parseBrandProfile(JSON.parse(saved)));
    } catch {
      setError('The saved Brand Kit could not be read. You can enter it again.');
    } finally {
      setLoaded(true);
    }
  }, []);

  function update(field: keyof BrandProfile, value: string) {
    setProfile((current) => ({ ...current, [field]: value }));
    setNotice('');
  }

  function save() {
    try {
      validateBrandProfile(profile);
      window.localStorage.setItem(storageKey, JSON.stringify(profile));
      setError(''); setNotice('Brand details saved in this browser. Your logo is not uploaded.');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The Brand Kit could not be saved.');
    }
  }

  async function download() {
    setError(''); setNotice('');
    try {
      const blob = await createBrandKitZip(profile, logo ? { name: logo.name, blob: logo } : undefined);
      downloadBlob(blob, 'applykit-brand-kit.zip');
      setNotice('Brand Kit ZIP created locally — banners, avatars, favicons, app icon, watermark, email assets, and palette exports included.');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The Brand Kit could not be created.');
    }
  }

  function downloadCss() {
    try {
      validateBrandProfile(profile);
      downloadBlob(new Blob([brandToCss(profile)], { type: 'text/css;charset=utf-8' }), 'applykit-brand.css');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The CSS could not be created.');
    }
  }

  const markSvg = brandMarkSvg(profile);
  const markPreview = logoUrl
    ? <img src={logoUrl} alt="Brand logo preview" />
    : <img src={svgDataUri(markSvg)} alt="Generated brand mark preview" />;
  const bannerSvg = brandChannelBannerSvg(profile, 'youtube');
  const [r1, g1, b1] = hexChannels(profile.primaryColor);
  const [r2, g2, b2] = hexChannels(profile.secondaryColor);

  return (
    <div>
      <div className="notice notice-primary"><strong>Brand Kit</strong><p className="small">Build a complete, professional asset pack from your own details. Everything is generated and packaged in this browser — no uploads, no stock imagery, no AI generation. Use only assets you own or are licensed to use.</p></div>
      <div className="grid-2 brand-kit-grid">
        <section className="card">
          <h2>Brand details</h2>
          <p className="small">Save your business details locally; the ZIP regenerates from them instantly.</p>
          <div className="field"><label htmlFor="brand-name">Brand or business name</label><input id="brand-name" value={profile.name} onChange={(event) => update('name', event.target.value)} /></div>
          <div className="field"><label htmlFor="brand-tagline">Tagline</label><input id="brand-tagline" value={profile.tagline} onChange={(event) => update('tagline', event.target.value)} /></div>
          <div className="form-row">
            <div className="field"><label htmlFor="brand-primary">Primary color</label><input id="brand-primary" type="color" value={profile.primaryColor} onChange={(event) => update('primaryColor', event.target.value)} /></div>
            <div className="field"><label htmlFor="brand-secondary">Secondary color</label><input id="brand-secondary" type="color" value={profile.secondaryColor} onChange={(event) => update('secondaryColor', event.target.value)} /></div>
          </div>
          <div className="field"><label htmlFor="brand-website">Website</label><input id="brand-website" type="url" value={profile.website} onChange={(event) => update('website', event.target.value)} placeholder="https://…" /></div>
          <div className="field"><label htmlFor="brand-email">Contact email</label><input id="brand-email" type="email" value={profile.email} onChange={(event) => update('email', event.target.value)} /></div>
          <label className="upload-zone"><strong>{logo ? logo.name : 'Choose your own logo (optional)'}</strong><span>Include a logo you own or have permission to use. A generated mark, favicon, and avatar are included either way.</span><input type="file" accept="image/*" onChange={(event) => { setLogo(event.target.files?.[0] ?? null); setError(''); setNotice(''); }} /></label>
          {logo ? <p className="small muted">{formatBytes(logo.size)} · the original is included in the ZIP</p> : null}
          {error ? <div className="notice notice-error" role="alert">{error}</div> : null}
          {notice ? <div className="notice notice-success" role="status">{notice}</div> : null}
          <div className="form-actions"><button className="button button-secondary" type="button" onClick={save} disabled={!loaded}>Save locally</button><button className="button button-primary" type="button" onClick={download}>{'Download Brand Kit ZIP (free)'}</button><button className="button button-secondary" type="button" onClick={downloadCss}>Download CSS</button></div>
        </section>
        <section className="card">
          <h2>Live previews</h2>
          <div className="brand-asset-previews">
            <PreviewTile title="Logo" caption={logo ? logo.name : 'Generated SVG starting mark'}>{markPreview}</PreviewTile>
            <PreviewTile title="Favicon" caption="PNG + ICO in the ZIP">{markPreview}</PreviewTile>
            <PreviewTile title="Profile / avatar" caption="400 & 800 px PNG + SVG">{<img src={svgDataUri(brandProfileSvg(profile))} alt="Profile image preview" />}</PreviewTile>
            <PreviewTile title="App icon" caption="512 px PNG + SVG">{<img src={svgDataUri(brandAppIconSvg(profile))} alt="App icon preview" />}</PreviewTile>
          </div>
          <figure className="brand-asset-preview"><h3>YouTube banner (2560×1440)</h3><div className="brand-preview-frame brand-preview-banner">{<img src={svgDataUri(bannerSvg)} alt="YouTube banner preview" />}</div><small>All six channel banners use standard published sizes; safe-area guides included.</small></figure>
          <div className="brand-color-swatches" aria-label="Brand color palette">
            <span style={{ background: profile.primaryColor }}><small>Primary<br />{profile.primaryColor}<br />rgb({r1}, {g1}, {b1})</small></span>
            <span style={{ background: profile.secondaryColor }}><small>Secondary<br />{profile.secondaryColor}<br />rgb({r2}, {g2}, {b2})</small></span>
          </div>
          <div className="divider" />
          <h3>What is inside the free kit</h3>
          <ul className="file-list">
            <li><span>banners/</span><span>YouTube, X, Facebook, LinkedIn, Etsy, Shopify — editable SVG + safe-area guides</span></li>
            <li><span>profile/ · app-icon/</span><span>Avatar images and app icon (SVG + PNG)</span></li>
            <li><span>favicon/</span><span>ICO, PNG, SVG, apple-touch-icon, 192/512 icons</span></li>
            <li><span>watermark/ · email/</span><span>Watermark SVG + tile PNG, email header, HTML signature</span></li>
            <li><span>colors.json · colors.css · colors.hex.txt · colors.rgb.txt</span><span>Palette exports (HEX / RGB / CSS)</span></li>
            <li><span>brand.css · brand.json · logo/</span><span>Tokens, metadata, original logo</span></li>
          </ul>
        </section>
      </div>
      <section className="card" style={{ marginTop: 18 }}>
        <h2>Expanded Seller Brand Kit</h2>
        <p className="small">Everything in the free kit plus editable photo/text banner and social template variants, a business card (SVG + print-ready PDF), an invoice header (SVG + PDF), and a guidelines PDF with the size table. The basic kit above remains free; the expanded pack requires one credit, Seller Pro, or an owner-created email-access grant.</p>
        <div className="grid-3 brand-expanded-previews">
          <PreviewTile title="Banner — photo variant" caption="templates/banner-photo-template.svg">{<img src={svgDataUri(templatePreview(profile, 'banner', 'photo'))} alt="Photo banner template preview" />}</PreviewTile>
          <PreviewTile title="Banner — text variant" caption="templates/banner-text-template.svg">{<img src={svgDataUri(templatePreview(profile, 'banner', 'text'))} alt="Text banner template preview" />}</PreviewTile>
          <PreviewTile title="Business card" caption="business-card/ · 3.5×2 in">{<img src={svgDataUri(businessCardPreview(profile))} alt="Business card preview" />}</PreviewTile>
          <PreviewTile title="Invoice header" caption="invoice/ · SVG + PDF">{<img src={svgDataUri(invoiceHeaderPreview(profile))} alt="Invoice header preview" />}</PreviewTile>
          <PreviewTile title="Email signature" caption="email/email-signature.html">{<div className="brand-signature-preview" dangerouslySetInnerHTML={{ __html: brandEmailSignatureHtml(profile) }} />}</PreviewTile>
          <PreviewTile title="Watermark" caption="watermark/ · SVG + tile PNG">{<img src={svgDataUri(brandWatermarkSvg(profile))} alt="Watermark preview" />}</PreviewTile>
        </div>
        <PaidExportButton tool="brand-kit-expanded" confirmBeforeCharge label="Download expanded Brand Kit" busyLabel="Authorizing expanded kit…" disabled={!profile.name.trim()} revision={JSON.stringify(profile)} getOutput={async () => ({ blob: await createExpandedBrandKitZip(profile, logo ? { name: logo.name, blob: logo } : undefined), filename: 'applykit-expanded-brand-kit.zip' })} />
      </section>
    </div>
  );
}

function hexChannels(hex: string): [number, number, number] {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

/* Local template sketches mirroring the generated SVGs for honest previews. */
function templatePreview(profile: BrandProfile, kind: 'banner' | 'social', variant: 'photo' | 'text'): string {
  const height = kind === 'banner' ? 630 : 1200;
  const photoBox = variant === 'photo'
    ? `<rect x="70" y="${kind === 'banner' ? 150 : 430}" width="500" height="${kind === 'banner' ? 340 : 500}" rx="18" fill="#ffffff" opacity="0.16"/><text x="320" y="${kind === 'banner' ? 330 : 690}" text-anchor="middle" font-family="Arial, sans-serif" font-size="26" fill="#ffffff" opacity="0.9">PLACE YOUR PHOTO HERE</text>`
    : `<text x="70" y="${kind === 'banner' ? 400 : 700}" font-family="Arial, sans-serif" font-size="56" font-weight="700" fill="#ffffff" opacity="0.95">HEADLINE GOES HERE</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="${height}" viewBox="0 0 1200 ${height}"><rect width="1200" height="${height}" fill="${profile.secondaryColor}"/><rect x="40" y="40" width="1120" height="${height - 80}" rx="24" fill="${profile.primaryColor}"/><text x="70" y="110" font-family="Arial, sans-serif" font-size="24" font-weight="700" fill="#ffffff" letter-spacing="4">${kind.toUpperCase()} TEMPLATE — ${variant.toUpperCase()}</text><text x="70" y="${kind === 'banner' ? 210 : 300}" font-family="Arial, sans-serif" font-size="64" font-weight="700" fill="#ffffff">${profile.name || 'Your brand'}</text>${photoBox}</svg>`;
}

function businessCardPreview(profile: BrandProfile): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1050" height="600" viewBox="0 0 1050 600"><rect width="1050" height="600" fill="${profile.secondaryColor}"/><rect width="1050" height="140" fill="${profile.primaryColor}"/><text x="42" y="86" font-family="Arial, sans-serif" font-size="44" font-weight="700" fill="#ffffff">${profile.name || 'Your brand'}</text><text x="42" y="230" font-family="Arial, sans-serif" font-size="26" fill="#ffffff">${profile.tagline || 'Your tagline'}</text><text x="42" y="500" font-family="Arial, sans-serif" font-size="24" fill="#ffffff">${profile.website || 'yourwebsite.example'}</text></svg>`;
}

function invoiceHeaderPreview(profile: BrandProfile): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="280" viewBox="0 0 1200 280"><rect width="1200" height="280" fill="${profile.primaryColor}"/><text x="60" y="110" font-family="Arial, sans-serif" font-size="52" font-weight="700" fill="#ffffff">${profile.name || 'Your brand'}</text><text x="940" y="110" font-family="Arial, sans-serif" font-size="40" font-weight="700" fill="#ffffff">INVOICE</text><rect x="60" y="196" width="1080" height="4" fill="#ffffff" opacity="0.6"/></svg>`;
}
