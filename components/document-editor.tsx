'use client';

import { useEffect, useState, type ReactNode } from 'react';
import dynamic from 'next/dynamic';
import { AiSuggestion } from '@/components/ai-suggestion';
import { Icon } from '@/components/icons';
import { CvDocumentPreview } from '@/components/cv-document-preview';
import { JobPostingPanel } from '@/components/job-posting-upload';
import { createProfilePdf } from '@/lib/document-pdf';
import { cvSampleProfile, profileHasContent } from '@/lib/cv-document';
import { PaidExportButton } from '@/components/paid-export-button';
import { emptyProfile, importedFieldsAfterEdit, profileToText, type Profile } from '@/lib/profile';
import { isCvTemplate, modernCvTemplates, type CvTemplate } from '@/lib/cv-templates';
import { useSupabaseSession } from '@/lib/use-supabase-session';
import type { AiField } from '@/lib/ai-policy';

const storageKey = 'applykit-profile-v1';
const importedStorageKey = 'applykit-profile-imported-fields-v1';
const templateKey = 'applykit-cv-template-v1';

const DocumentUploadPanel = dynamic(
  () => import('@/components/document-upload').then((module) => module.DocumentUploadPanel),
  { ssr: false, loading: () => <div className="notice">Loading local document import…</div> },
);

export function DocumentEditor({ mode }: { mode: 'cv' | 'cover-letter' }) {
  const { session, checked } = useSupabaseSession();
  const [profile, setProfile] = useState<Profile>(emptyProfile);
  const [importedFields, setImportedFields] = useState<Set<keyof Profile>>(new Set());
  const [template, setTemplate] = useState<CvTemplate>('modern');
  const [importApproval, setImportApproval] = useState<'none' | 'pending' | 'approved'>('none');
  const [loaded, setLoaded] = useState(false);
  const [saved, setSaved] = useState(false);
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
      if (isCvTemplate(savedTemplate)) setTemplate(savedTemplate);
    } catch {
      setError('The locally saved profile could not be read.');
    } finally {
      setLoaded(true);
    }
  }, []);

  function update(field: keyof Profile, value: string, reviewedAi = false) {
    setProfile((current) => ({ ...current, [field]: value }));
    setImportedFields((current) => importedFieldsAfterEdit(current, field, value, reviewedAi));
    if (importApproval === 'approved' && importedFields.has(field)) setImportApproval('pending');
    setSaved(false);
  }

  function applyFields(fields: Partial<Profile>) {
    setProfile((current) => ({ ...current, ...fields }));
    setImportedFields((current) => new Set([...current, ...(Object.keys(fields) as Array<keyof Profile>)]));
    setSaved(false);
    setError('');
  }

  function autoFillFields(fields: Partial<Profile>) {
    applyFields(fields);
    setImportApproval(Object.keys(fields).length ? 'pending' : 'none');
  }

  function approveImport() {
    setImportApproval('approved');
    setError('');
  }

  function saveLocally() {
    if (importApproval === 'pending') {
      setError('Review the auto-filled fields and approve the document import before saving.');
      return;
    }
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
      {importApproval === 'pending' ? <div className="notice notice-warning" role="status"><strong>Review required before proceeding</strong><p className="small">Extracted fields are auto-filled below. Check them carefully and use “Approve extracted fields &amp; continue” in the import panel before saving or downloading.</p></div> : null}
      {mode === 'cv' ? <section className="card cv-template-picker">
        <div className="card-heading-row"><div><span className="eyebrow">CHOOSE YOUR LAYOUT</span><h2>{modernCvTemplates.length} CV templates</h2></div><Icon name="template" className="card-heading-icon" /></div>
        <p className="small">Preview a style before uploading a document or creating your CV. Regional names describe visual conventions, not official formatting requirements. Your selection also applies to the live preview and PDF.</p>
        <div className="cv-template-grid">{modernCvTemplates.map((item) => <button type="button" className={`cv-template-card ${template === item.id ? 'active' : ''}`} key={item.id} aria-pressed={template === item.id} onClick={() => { setTemplate(item.id); setSaved(false); }}>
          <CvDocumentPreview profile={profileHasContent(profile) ? profile : cvSampleProfile} template={item.id} mini />
          <strong>{item.name}</strong><small>{item.description}</small>
        </button>)}</div>
      </section> : null}
      {mode === 'cv' ? <DocumentUploadPanel onAutoFill={autoFillFields} onApprove={approveImport} approvalStatus={importApproval} /> : <DocumentUploadPanel onAutoFill={autoFillFields} onApprove={approveImport} approvalStatus={importApproval} variant="cover-letter" />}
      {mode === 'cover-letter' ? <JobPostingPanel onDetected={(candidates) => {
        if (candidates.jobTitle) update('jobTitle', candidates.jobTitle);
        if (candidates.company) update('company', candidates.company);
      }} /> : null}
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
                  {modernCvTemplates.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}
                  <option value="classic">Classic (legacy)</option>
                  <option value="compact">Compact (legacy)</option>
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
            <button className="button button-secondary" type="button" onClick={saveLocally} disabled={!loaded || importApproval === 'pending'}>Save profile locally</button>
            <PaidExportButton
              tool={mode === 'cv' ? 'cv-export' : 'cover-letter-export'}
              label={mode === 'cv' ? 'Download CV — 1 credit' : 'Download Cover Letter — 1 credit'}
              busyLabel="Authorizing PDF…"
              confirmBeforeCharge
              documentName={mode === 'cv' ? 'CV' : 'Cover letter'}
              disabled={!loaded || importApproval === 'pending'}
              revision={JSON.stringify([mode, profile, mode === 'cv' ? template : 'classic', [...importedFields]])}
              getOutput={async () => ({
                blob: await createProfilePdf(profile, mode, { template: mode === 'cv' ? template : 'classic' }),
                filename: `${mode === 'cv' ? 'cv' : 'cover-letter'}-${profile.fullName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'applykit'}.pdf`,
              })}
            />
            {saved ? <span className="notice notice-success small saved-notice">Saved in this browser</span> : null}
          </div>
        </section>
        <section className="card preview-card">
          <div className="card-heading-row"><div><span className="eyebrow">LIVE PREVIEW</span><h2>Document preview</h2></div><Icon name={mode === 'cv' ? 'cv' : 'word'} className="card-heading-icon" /></div>
          <p className="small">Review the full readable preview for free. The downloadable PDF is generated locally only after the entitlement check succeeds.</p>
          <div className={`document-preview ${mode === 'cv' ? 'cv-preview' : ''}`}>{mode === 'cv'
            ? <CvDocumentPreview profile={profile} template={template} />
            : profileToText(profile, mode) || 'Start entering your details to see a preview.'}</div>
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
