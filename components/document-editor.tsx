'use client';

import { useEffect, useState, type ReactNode } from 'react';
import dynamic from 'next/dynamic';
import { AiSuggestion } from '@/components/ai-suggestion';
import { Icon } from '@/components/icons';
import { createProfilePdf } from '@/lib/document-pdf';
import { downloadBlob } from '@/lib/image';
import { emptyProfile, importedFieldsAfterEdit, profileToText, type Profile } from '@/lib/profile';
import { useSupabaseSession } from '@/lib/use-supabase-session';
import type { AiField } from '@/lib/ai-policy';

const storageKey = 'applykit-profile-v1';
const importedStorageKey = 'applykit-profile-imported-fields-v1';
const templateKey = 'applykit-cv-template-v1';
type CvTemplate = 'classic' | 'modern' | 'compact';

const DocumentUploadPanel = dynamic(
  () => import('@/components/document-upload').then((module) => module.DocumentUploadPanel),
  { ssr: false, loading: () => <div className="notice">Loading local document import…</div> },
);

export function DocumentEditor({ mode }: { mode: 'cv' | 'cover-letter' }) {
  const { session, checked } = useSupabaseSession();
  const [profile, setProfile] = useState<Profile>(emptyProfile);
  const [importedFields, setImportedFields] = useState<Set<keyof Profile>>(new Set());
  const [template, setTemplate] = useState<CvTemplate>('classic');
  const [loaded, setLoaded] = useState(false);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    try {
      const savedProfile = window.localStorage.getItem(storageKey);
      if (savedProfile) setProfile({ ...emptyProfile, ...JSON.parse(savedProfile) });
      const savedImportedFields = window.localStorage.getItem(importedStorageKey);
      if (savedImportedFields) {
        const parsed: unknown = JSON.parse(savedImportedFields);
        if (Array.isArray(parsed)) {
          setImportedFields(new Set(parsed.filter((field): field is keyof Profile => typeof field === 'string' && Object.prototype.hasOwnProperty.call(emptyProfile, field))));
        }
      }
      const savedTemplate = window.localStorage.getItem(templateKey);
      if (savedTemplate === 'classic' || savedTemplate === 'modern' || savedTemplate === 'compact') setTemplate(savedTemplate);
    } catch {
      setError('The locally saved profile could not be read.');
    } finally {
      setLoaded(true);
    }
  }, []);

  function update(field: keyof Profile, value: string, reviewedAi = false) {
    setProfile((current) => ({ ...current, [field]: value }));
    setImportedFields((current) => importedFieldsAfterEdit(current, field, value, reviewedAi));
    setSaved(false);
  }

  function applyFields(fields: Partial<Profile>) {
    setProfile((current) => ({ ...current, ...fields }));
    setImportedFields((current) => new Set([...current, ...(Object.keys(fields) as Array<keyof Profile>)]));
    setSaved(false);
    setError('');
  }

  function saveLocally() {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(profile));
      window.localStorage.setItem(importedStorageKey, JSON.stringify([...importedFields]));
      if (mode === 'cv') window.localStorage.setItem(templateKey, template);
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
      const blob = await createProfilePdf(profile, mode, { template: mode === 'cv' ? template : 'classic' });
      downloadBlob(blob, `${mode === 'cv' ? 'cv' : 'cover-letter'}-${profile.fullName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'applykit'}.pdf`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The PDF could not be created.');
    } finally {
      setBusy(false);
    }
  }

  // Uploaded text remains browser-local. Only manually entered profile text is
  // eligible for AI context, even after a reviewed import has populated a field.
  const manualText = (field: keyof Profile) => importedFields.has(field) ? '' : profile[field];
  const aiContext = mode === 'cover-letter'
    ? [manualText('company') ? `Target company: ${manualText('company')}` : '', manualText('summary'), manualText('experience'), manualText('skills')].filter(Boolean).join('\n\n')
    : [manualText('summary'), manualText('experience'), manualText('skills')].filter(Boolean).join('\n\n');
  const aiProfession = mode === 'cv'
    ? manualText('profession') || manualText('headline')
    : manualText('jobTitle') || manualText('profession');
  const aiAction = (field: AiField): ReactNode => (
    <AiSuggestion
      key={field}
      mode={mode}
      field={field}
      profession={aiProfession}
      context={aiContext}
      currentText={manualText(field)}
      accessToken={session?.access_token}
      authChecked={checked}
      onApply={(text) => update(field, text, true)}
    />
  );

  return (
    <div className="document-editor">
      {importedFields.size ? <div className="notice"><strong>Document-imported text stays out of AI requests.</strong><p className="small">Clear and re-enter an imported field before using it as AI context. Your uploaded documents are never sent to a provider.</p></div> : null}
      {mode === 'cv' ? <DocumentUploadPanel onApply={applyFields} /> : null}
      <div className="grid-2 cv-editor-grid">
        <section className="card editor-card">
          <div className="card-heading-row">
            <div><span className="eyebrow">{mode === 'cv' ? 'CV WORKSPACE' : 'COVER LETTER'}</span><h2>Your details</h2></div>
            <Icon name={mode === 'cv' ? 'cv' : 'word'} className="card-heading-icon" />
          </div>
          <p className="small">This profile is saved only in this browser when you choose “Save profile”. AI suggestions require sign-in and are always reviewed before applying.</p>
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
              <Field label="Profession / target role" value={profile.profession} onChange={(value) => update('profession', value)} placeholder="For example, Accountant" />
              <Field label="Professional headline" value={profile.headline} onChange={(value) => update('headline', value)} action={aiAction('headline')} />
              <TextField label="Profile summary" value={profile.summary} onChange={(value) => update('summary', value)} action={aiAction('summary')} />
              <TextField label="Experience / duties" value={profile.experience} onChange={(value) => update('experience', value)} placeholder={'Role · company · dates\nAchievements and responsibilities'} action={aiAction('experience')} />
              <TextField label="Skills" value={profile.skills} onChange={(value) => update('skills', value)} action={aiAction('skills')} />
              <TextField label="Education" value={profile.education} onChange={(value) => update('education', value)} />
              <div className="field">
                <label htmlFor="cv-template">CV style</label>
                <select id="cv-template" value={template} onChange={(event) => { setTemplate(event.target.value as CvTemplate); setSaved(false); }}>
                  <option value="classic">Classic</option>
                  <option value="modern">Modern</option>
                  <option value="compact">Compact</option>
                </select>
                <small>Choose a lightweight layout for the local PDF preview and download.</small>
              </div>
              <div className="notice ai-policy-note"><strong>AI is limited to appropriate wording.</strong><p className="small">Headline, summary, duties, skills, and cover-letter body can have suggestions. Identity details, target facts, degrees, education, dates, and study duration stay manual or come from your reviewed local document import.</p></div>
            </>
          ) : (
            <>
              <div className="form-row">
                <Field label="Job title" value={profile.jobTitle} onChange={(value) => update('jobTitle', value)} />
                <Field label="Company" value={profile.company} onChange={(value) => update('company', value)} />
              </div>
              <TextField label="Cover letter" value={profile.coverLetter} onChange={(value) => update('coverLetter', value)} placeholder={'Dear hiring manager,\n\nWrite your letter here…'} action={aiAction('coverLetter')} />
              <div className="notice ai-policy-note"><strong>Review every AI-drafted sentence.</strong><p className="small">AI can suggest the letter body only. Your target job title, company, employment facts, education, dates, and contact details remain under your control.</p></div>
            </>
          )}
          {error ? <div className="notice notice-error" role="alert">{error}</div> : null}
          <div className="form-actions">
            <button className="button button-secondary" type="button" onClick={saveLocally} disabled={!loaded}>Save profile locally</button>
            <button className="button button-primary" type="button" onClick={download} disabled={busy || !loaded}>{busy ? 'Creating PDF…' : 'Download PDF'}</button>
            {saved ? <span className="notice notice-success small saved-notice">Saved in this browser</span> : null}
          </div>
        </section>
        <section className="card preview-card">
          <div className="card-heading-row"><div><span className="eyebrow">LIVE PREVIEW</span><h2>Document preview</h2></div><Icon name="file" className="card-heading-icon" /></div>
          <p className="small">Review the text before downloading. The PDF is generated locally.</p>
          <div className={`document-preview ${mode === 'cv' ? `cv-preview template-${template}` : ''}`}>{profileToText(profile, mode) || 'Start entering your details to see a preview.'}</div>
        </section>
      </div>
    </div>
  );
}

function Field({ label, value, onChange, type = 'text', placeholder, action }: { label: string; value: string; onChange: (value: string) => void; type?: string; placeholder?: string; action?: ReactNode }) {
  return <div className="field"><div className="field-label-row"><label>{label}</label>{action}</div><input aria-label={label} type={type} value={value} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} /></div>;
}

function TextField({ label, value, onChange, placeholder, action }: { label: string; value: string; onChange: (value: string) => void; placeholder?: string; action?: ReactNode }) {
  return <div className="field"><div className="field-label-row"><label>{label}</label>{action}</div><textarea aria-label={label} value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} /></div>;
}
