'use client';

import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { WORLD_COUNTRIES } from '@/lib/countries';
import { categoriesForCountry, launchEnabledPhotoSpecs, PHOTO_DISCLAIMER } from '@/lib/photo-specs';
import { formatBytes } from '@/lib/image';

export function PassportMaker() {
  const searchParams = useSearchParams();
  const [countryCode, setCountryCode] = useState('');
  const [specSlug, setSpecSlug] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [error, setError] = useState('');
  const categories = useMemo(() => countryCode ? categoriesForCountry(countryCode) : [], [countryCode]);
  const selectedSpec = categories.find((spec) => spec.slug === specSlug);
  const country = WORLD_COUNTRIES.find((item) => item.code === countryCode);

  useEffect(() => {
    const slug = searchParams.get('spec');
    const spec = launchEnabledPhotoSpecs.find((item) => item.slug === slug);
    if (spec) {
      setCountryCode(spec.countryCode);
      setSpecSlug(spec.slug);
    }
  }, [searchParams]);

  useEffect(() => {
    if (!file) {
      setPreviewUrl('');
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  function chooseFile(selected: File | undefined) {
    setError('');
    if (!selected) return;
    if (!selected.type.startsWith('image/')) {
      setError('Choose an image file.');
      return;
    }
    setFile(selected);
  }

  return (
    <div className="grid-2">
      <section className="card">
        <h2>1. Choose a country &amp; category</h2>
        <p className="small">Upload is available first. Country categories are populated only from the verified public catalog.</p>
        <div className="field">
          <label htmlFor="photo-country">Country or territory</label>
          <select id="photo-country" value={countryCode} onChange={(event) => { setCountryCode(event.target.value); setSpecSlug(''); }}>
            <option value="">Select a country or territory</option>
            {WORLD_COUNTRIES.map((item) => <option value={item.code} key={item.code}>{item.name} ({item.code})</option>)}
          </select>
          <small>{WORLD_COUNTRIES.length} ISO 3166-1 alpha-2 country/territory entries are listed.</small>
        </div>
        <div className="field">
          <label htmlFor="photo-category">Photo category</label>
          <select id="photo-category" value={specSlug} disabled={!countryCode || categories.length === 0} onChange={(event) => setSpecSlug(event.target.value)}>
            <option value="">{countryCode && categories.length === 0 ? 'Requirements being verified' : 'Select a category'}</option>
            {categories.map((spec) => <option value={spec.slug} key={spec.slug}>{spec.categoryLabel}</option>)}
          </select>
        </div>
        {countryCode && categories.length === 0 ? <div className="catalog-status"><strong>Requirements being verified</strong><span>Crop and export stay disabled for {country?.name}.</span></div> : null}
        {selectedSpec ? <div className="notice notice-success"><strong>{selectedSpec.categoryLabel}</strong><p className="small">Source checked {selectedSpec.lastVerifiedDate}. <a href={selectedSpec.officialSourceUrl} target="_blank" rel="noreferrer">Official source</a></p></div> : null}

        <div className="divider" />
        <h2>2. Upload your photo</h2>
        <label className="upload-zone">
          <strong>{file ? 'Choose a different photo' : 'Upload a photo'}</strong>
          <span>Your photo is previewed locally; it is not uploaded for processing.</span>
          <input type="file" accept="image/*" onChange={(event) => chooseFile(event.target.files?.[0])} />
        </label>
        {file ? <div className="output-meta"><span><strong>{file.name}</strong></span><span>{formatBytes(file.size)}</span></div> : null}
        {error ? <div className="notice notice-error" role="alert">{error}</div> : null}
      </section>

      <section className="card">
        <h2>Preview &amp; compliance</h2>
        {previewUrl ? <div className="preview-wrap"><img src={previewUrl} alt="Passport photo upload preview" /></div> : <div className="preview-wrap"><div className="preview-placeholder">Your photo preview will appear here.</div></div>}
        <div className="divider" />
        <div className="disabled-control">
          <strong>Crop &amp; export</strong>
          <p className="small">Available only when a photo, country, and verified launch-enabled category are selected. No category is launch-enabled in this local build yet.</p>
          <button className="button button-primary" type="button" disabled>Crop to official specification</button>
        </div>
        <div className="notice notice-warning" style={{ marginTop: 16 }}>{PHOTO_DISCLAIMER}</div>
        <p className="small muted">Software cannot judge expression, glasses, shadows, clothing, recency, or originality. Review the official instructions yourself.</p>
      </section>
    </div>
  );
}
