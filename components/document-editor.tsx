'use client';

import { useEffect, useState } from 'react';
import { createProfilePdf } from '@/lib/document-pdf';
import { downloadBlob } from '@/lib/image';
import { emptyProfile, profileToText, type Profile } from '@/lib/profile';

const storageKey = 'applykit-profile-v1';

export function DocumentEditor({ mode }: { mode: 'cv' | 'cover-letter' }) {
  const [profile, setProfile] = useState<Profile>(emptyProfile);
  const [loaded, setLoaded] = useState(false);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    try {
      const savedProfile = window.localStorage.getItem(storageKey);
      if (savedProfile) setProfile({ ...emptyProfile, ...JSON.parse(savedProfile) });
    } catch {
      setError('The locally saved profile could not be read.');
    } finally {
      setLoaded(true);
    }
  }, []);

  function update(field: keyof Profile, value: string) {
    setProfile((current) => ({ ...current, [field]: value }));
    setSaved(false);
  }

  function saveLocally() {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(profile));
      setSaved(true);
      setError('');
    } catch {
      setError('This browser could not save the profile locally.');
    }
  }

  async function download() {
    setBusy(true);
    setError('');
    try {
      const blob = await createProfilePdf(profile, mode);
      downloadBlob(blob, `${mode === 'cv' ? 'cv' : 'cover-letter'}-${profile.fullName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'applykit'}.pdf`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The PDF could not be created.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid-2">
      <section className="card">
        <h2>Your details</h2>
        <p className="small">This profile is saved only in this browser when you choose “Save profile”. It is not sent to a server.</p>
        <div className="form-row">
          <Field label="Full name" value={profile.fullName} onChange={(value) => update('fullName', value)} />
          <Field label="Email" type="email" value={profile.email} onChange={(value) => update('email', value)} />
        </div>
        <div className="form-row">
          <Field label="Phone" value={profile.phone} onChange={(value) => update('phone', value)} />
          <Field label="Location" value={profile.location} onChange={(value) => update('location', value)} />
        </div>
        {mode === 'cv' ? (
          <>
            <Field label="Professional headline" value={profile.headline} onChange={(value) => update('headline', value)} />
            <TextField label="Profile summary" value={profile.summary} onChange={(value) => update('summary', value)} />
            <TextField label="Experience" value={profile.experience} onChange={(value) => update('experience', value)} placeholder="Role · company · dates\nAchievements and responsibilities" />
            <TextField label="Skills" value={profile.skills} onChange={(value) => update('skills', value)} />
            <TextField label="Education" value={profile.education} onChange={(value) => update('education', value)} />
          </>
        ) : (
          <>
            <div className="form-row">
              <Field label="Job title" value={profile.jobTitle} onChange={(value) => update('jobTitle', value)} />
              <Field label="Company" value={profile.company} onChange={(value) => update('company', value)} />
            </div>
            <TextField label="Cover letter" value={profile.coverLetter} onChange={(value) => update('coverLetter', value)} placeholder="Dear hiring manager,\n\nWrite your letter here…" />
          </>
        )}
        {error ? <div className="notice notice-error" role="alert">{error}</div> : null}
        <div className="form-actions">
          <button className="button button-secondary" type="button" onClick={saveLocally} disabled={!loaded}>Save profile locally</button>
          <button className="button button-primary" type="button" onClick={download} disabled={busy || !loaded}>{busy ? 'Creating PDF…' : 'Download PDF'}</button>
          {saved ? <span className="notice notice-success small" style={{ padding: '8px 10px' }}>Saved in this browser</span> : null}
        </div>
      </section>
      <section className="card">
        <h2>Document preview</h2>
        <p className="small">Review the text before downloading. The PDF is generated locally.</p>
        <div className="document-preview">{profileToText(profile, mode) || 'Start entering your details to see a preview.'}</div>
      </section>
    </div>
  );
}

function Field({ label, value, onChange, type = 'text' }: { label: string; value: string; onChange: (value: string) => void; type?: string }) {
  return <div className="field"><label>{label}<input type={type} value={value} onChange={(event) => onChange(event.target.value)} /></label></div>;
}

function TextField({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (value: string) => void; placeholder?: string }) {
  return <div className="field"><label>{label}<textarea value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} /></label></div>;
}
