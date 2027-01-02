'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { CvDocumentPreview } from '@/components/cv-document-preview';
import { PaidExportButton } from '@/components/paid-export-button';
import { createApplicationBundle } from '@/lib/application-bundle';
import { isCvTemplate, modernCvTemplates, type CvTemplate } from '@/lib/cv-templates';
import { profileHasContent } from '@/lib/cv-document';
import { emptyProfile, profileToText, type Profile } from '@/lib/profile';

const storageKey = 'applykit-profile-v1';
const templateKey = 'applykit-cv-template-v1';

export function ApplicationBundle() {
  const [profile, setProfile] = useState<Profile>(emptyProfile);
  const [template, setTemplate] = useState<CvTemplate>('modern');
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(storageKey);
      if (saved) setProfile({ ...emptyProfile, ...JSON.parse(saved) });
      const savedTemplate = window.localStorage.getItem(templateKey);
      if (isCvTemplate(savedTemplate)) setTemplate(savedTemplate);
    } catch {
      setError('The saved profile could not be read. You can still open the document editors.');
    } finally {
      setLoaded(true);
    }
  }, []);

  const hasContent = profileHasContent(profile);
  const filenameName = profile.fullName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'applykit';

  return <div className="grid-2 application-bundle-grid">
    <section className="card">
      <span className="eyebrow">TWO DOCUMENTS · ONE ZIP</span>
      <h2>Download your application bundle</h2>
      <p className="small">The ZIP contains exactly <strong>cv.pdf</strong> and <strong>cover-letter.pdf</strong>. It does not add photos, a README, or a free third document.</p>
      <div className="notice notice-primary">
        <strong>2 credits total without a Pass · 0 extra with a Job-Search Pass</strong>
        <p className="small">Without coverage, the charge is 1 credit for the CV + 1 credit for the cover letter, with no bundle discount. A Job-Search Pass or owner-created email access can cover each document; any uncovered document costs 1 credit.</p>
      </div>
      <div className="field">
        <label htmlFor="bundle-cv-template">CV style in the ZIP</label>
        <select id="bundle-cv-template" value={template} onChange={(event) => setTemplate(event.target.value as CvTemplate)}>
          {modernCvTemplates.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}
          <option value="classic">Classic (legacy)</option>
          <option value="compact">Compact (legacy)</option>
        </select>
        <small>Change the CV style here or in the CV editor. The cover letter uses the classic layout.</small>
      </div>
      <div className="inline-actions">
        <Link className="button button-secondary button-small" href="/cv-maker">Edit CV</Link>
        <Link className="button button-secondary button-small" href="/cover-letter-maker">Edit cover letter</Link>
      </div>
      {!hasContent ? <div className="notice notice-warning">Add your details in either editor before creating the ZIP. Previews remain available while you work.</div> : null}
      {error ? <div className="notice notice-error" role="alert">{error}</div> : null}
      <div className="form-actions">
        <PaidExportButton
          tool="application-bundle-export"
          label="Download CV + cover-letter ZIP"
          busyLabel="Authorizing both documents…"
          confirmBeforeCharge
          documentName="CV + cover-letter ZIP"
          disabled={!loaded || !hasContent}
          revision={JSON.stringify([profile, template])}
          getOutput={async () => ({
            blob: await createApplicationBundle(profile, template),
            filename: `application-bundle-${filenameName}.zip`,
          })}
        />
      </div>
      <p className="small muted">The confirmation shows the document name, cost, current balance, and credits remaining afterward—or Pass coverage—before any PDF or ZIP is generated.</p>
    </section>

    <section className="card preview-card">
      <span className="eyebrow">FREE READABLE PREVIEWS</span>
      <h2>Review before you pay</h2>
      <p className="small">Guests can review both documents here or in their editors, but must sign up before downloading.</p>
      <h3>CV preview</h3>
      <div className="document-preview cv-preview"><CvDocumentPreview profile={profile} template={template} /></div>
      <h3>Cover-letter preview</h3>
      <div className="document-preview conversion-preview">{hasContent ? profileToText(profile, 'cover-letter') : 'Start entering your details to see the cover-letter preview.'}</div>
    </section>
  </div>;
}
