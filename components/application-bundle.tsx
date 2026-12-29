'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { createApplicationBundle } from '@/lib/application-bundle';
import { downloadBlob } from '@/lib/image';
import { emptyProfile, type Profile } from '@/lib/profile';

const storageKey = 'applykit-profile-v1';

export function ApplicationBundle() {
  const [profile, setProfile] = useState<Profile>(emptyProfile);
  const [photos, setPhotos] = useState<File[]>([]);
  const [included, setIncluded] = useState<boolean[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(storageKey);
      if (saved) setProfile({ ...emptyProfile, ...JSON.parse(saved) });
    } catch {
      setError('The saved profile could not be read. You can still create a bundle and review it before downloading.');
    }
  }, []);

  function choosePhotos(files: FileList | null) {
    const next = Array.from(files ?? []);
    if (next.some((file) => !file.type.startsWith('image/'))) {
      setError('Choose image files only for the photo section.');
      return;
    }
    if (next.length > 12) {
      setError('Choose up to 12 photos for one bundle.');
      return;
    }
    setPhotos(next);
    setIncluded(next.map(() => false));
    setError('');
    setNotice('');
  }

  async function generate() {
    setBusy(true); setError(''); setNotice('');
    try {
      const selected = photos.filter((_, index) => included[index]).map((file) => ({ name: file.name, blob: file }));
      const blob = await createApplicationBundle(profile, selected);
      downloadBlob(blob, 'applykit-application-bundle.zip');
      setNotice(`Application bundle created with ${selected.length} selected photo${selected.length === 1 ? '' : 's'}.`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The application bundle could not be created.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid-2">
      <section className="card">
        <h2>1. Review your documents</h2>
        <p className="small">The bundle uses the profile saved in this browser. Review both PDFs before downloading.</p>
        <div className="inline-actions">
          <Link className="button button-secondary button-small" href="/cv-maker">Edit CV profile</Link>
          <Link className="button button-secondary button-small" href="/cover-letter-maker">Edit cover letter</Link>
        </div>
        <div className="divider" />
        <h2>2. Select permitted photos</h2>
        <p className="small">Photos are included only when you explicitly select them. They are not uploaded for processing.</p>
        <label className="upload-zone">
          <strong>{photos.length ? `${photos.length} photo${photos.length === 1 ? '' : 's'} selected` : 'Choose photos'}</strong>
          <span>JPG, PNG, WebP, or another browser-supported image</span>
          <input type="file" accept="image/*" multiple onChange={(event) => choosePhotos(event.target.files)} />
        </label>
        {photos.length ? <ul className="file-list">{photos.map((photo, index) => <li key={`${photo.name}-${index}`}><label className="checkbox-row"><input type="checkbox" checked={included[index]} onChange={(event) => setIncluded((current) => current.map((value, itemIndex) => itemIndex === index ? event.target.checked : value))} /> Include {photo.name}</label><span className="small muted">{photo.type || 'image'}</span></li>)}</ul> : null}
        {error ? <div className="notice notice-error" role="alert">{error}</div> : null}
        {notice ? <div className="notice notice-success" role="status">{notice}</div> : null}
        <div className="form-actions">
          <button className="button button-primary" type="button" onClick={generate} disabled={busy}>{busy ? 'Creating ZIP…' : 'Create application bundle'}</button>
        </div>
      </section>
      <section className="card">
        <h2>What is included</h2>
        <ul className="file-list">
          <li><span>cv.pdf</span><span>Generated locally</span></li>
          <li><span>cover-letter.pdf</span><span>Generated locally</span></li>
          <li><span>photos/</span><span>Only your checked images</span></li>
          <li><span>README.txt</span><span>Review and consent notes</span></li>
        </ul>
        <div className="notice notice-primary"><strong>Before you submit</strong><p className="small">Check that every document is complete and every photo meets the official requirements for its intended application. ApplyKit does not judge acceptance.</p></div>
      </section>
    </div>
  );
}
