'use client';

import { useEffect, useState } from 'react';
import { downloadBlob, formatBytes } from '@/lib/image';
import { PaidExportButton } from '@/components/paid-export-button';
import {
  brandMarkSvg,
  brandToCss,
  createBrandKitZip,
  createExpandedBrandKitZip,
  defaultBrandProfile,
  parseBrandProfile,
  validateBrandProfile,
  type BrandProfile,
} from '@/lib/brand-kit';

const storageKey = 'applykit-brand-kit-v1';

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
      setNotice('Brand Kit ZIP created locally.');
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

  return (
    <div className="grid-2">
      <section className="card">
        <h2>Brand details</h2>
        <p className="small">Save your own business details locally. No logo, brand asset, or listing content is sent to a server.</p>
        <div className="field"><label htmlFor="brand-name">Brand or business name</label><input id="brand-name" value={profile.name} onChange={(event) => update('name', event.target.value)} /></div>
        <div className="field"><label htmlFor="brand-tagline">Tagline</label><input id="brand-tagline" value={profile.tagline} onChange={(event) => update('tagline', event.target.value)} /></div>
        <div className="form-row">
          <div className="field"><label htmlFor="brand-primary">Primary color</label><input id="brand-primary" type="color" value={profile.primaryColor} onChange={(event) => update('primaryColor', event.target.value)} /></div>
          <div className="field"><label htmlFor="brand-secondary">Secondary color</label><input id="brand-secondary" type="color" value={profile.secondaryColor} onChange={(event) => update('secondaryColor', event.target.value)} /></div>
        </div>
        <div className="field"><label htmlFor="brand-website">Website</label><input id="brand-website" type="url" value={profile.website} onChange={(event) => update('website', event.target.value)} placeholder="https://…" /></div>
        <div className="field"><label htmlFor="brand-email">Contact email</label><input id="brand-email" type="email" value={profile.email} onChange={(event) => update('email', event.target.value)} /></div>
        <label className="upload-zone"><strong>{logo ? logo.name : 'Choose your own logo (optional)'}</strong><span>Include a logo you own or have permission to use. A generated mark and favicon are included either way.</span><input type="file" accept="image/*" onChange={(event) => { setLogo(event.target.files?.[0] ?? null); setError(''); setNotice(''); }} /></label>
        {logo ? <p className="small muted">{formatBytes(logo.size)} · the original is included in the ZIP</p> : null}
        {error ? <div className="notice notice-error" role="alert">{error}</div> : null}
        {notice ? <div className="notice notice-success" role="status">{notice}</div> : null}
        <div className="form-actions"><button className="button button-secondary" type="button" onClick={save} disabled={!loaded}>Save locally</button><button className="button button-primary" type="button" onClick={download}>{`Download Brand Kit ZIP`}</button><button className="button button-secondary" type="button" onClick={downloadCss}>Download CSS</button></div>
      </section>
      <section className="card">
        <h2>Brand preview</h2>
        <div className="brand-asset-previews">
          <div className="brand-asset-preview"><h3>Logo</h3><div className="brand-logo-preview">{logoUrl
            ? <img src={logoUrl} alt="Brand logo preview" />
            : <img src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(brandMarkSvg(profile))}`} alt="Generated brand mark preview" />}</div><small>{logo ? logo.name : 'Generated SVG starting mark'}</small></div>
          <div className="brand-asset-preview"><h3>Favicon</h3><div className="brand-favicon-preview">{logoUrl
            ? <img src={logoUrl} alt="Favicon preview" />
            : <img src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(brandMarkSvg(profile))}`} alt="Favicon preview" />}</div><small>PNG and ICO in the ZIP</small></div>
        </div>
        <div className="preview-wrap brand-preview" style={{ display: 'block', background: profile.secondaryColor, color: '#fff' }}>
          <div style={{ padding: 28 }}><strong style={{ fontSize: 26 }}>{profile.name || 'Your brand'}</strong><p style={{ color: 'inherit', marginTop: 12 }}>{profile.tagline || 'Your tagline'}</p><span style={{ display: 'inline-block', padding: '8px 12px', borderRadius: 8, background: profile.primaryColor }}>{profile.website || 'Your website'}</span></div>
        </div>
        <div className="brand-color-swatches" aria-label="Brand color palette"><span style={{ background: profile.primaryColor }}><small>Primary<br />{profile.primaryColor}</small></span><span style={{ background: profile.secondaryColor }}><small>Secondary<br />{profile.secondaryColor}</small></span></div>
        <div className="notice notice-primary" style={{ marginTop: 16 }}><strong>Complete local asset pack</strong><p className="small">The ZIP contains your original logo when supplied, an SVG brand mark, PNG and ICO favicons, an SVG favicon, color tokens, CSS, brand metadata, and usage notes. Use only assets you own or are licensed to use.</p></div>
        <div className="divider" />
        <h3>Expanded Seller Brand Kit</h3>
        <p className="small">Preview the additional banner, social template, listing template, and guidelines PDF locally. The basic kit above remains free; the expanded pack requires one credit, Seller Pro, or an owner-created email-access grant.</p>
        <ul className="file-list"><li><span>banners/brand-banner.svg</span><span>Editable banner</span></li><li><span>templates/</span><span>Social and listing templates</span></li><li><span>guidelines/brand-guidelines.pdf</span><span>Usage guidelines</span></li></ul>
        <PaidExportButton tool="brand-kit-expanded" confirmBeforeCharge label="Download expanded Brand Kit" busyLabel="Authorizing expanded kit…" disabled={!profile.name.trim()} revision={JSON.stringify(profile)} getOutput={async () => ({ blob: await createExpandedBrandKitZip(profile, logo ? { name: logo.name, blob: logo } : undefined), filename: 'applykit-expanded-brand-kit.zip' })} />
      </section>
    </div>
  );
}
