import type { Metadata } from 'next';
import Link from 'next/link';
import { Icon, type IconName } from '@/components/icons';
import { ToolShell } from '@/components/tool-shell';

export const metadata: Metadata = {
  title: 'Job Seekers Hub — CV, Cover Letter, ATS & Application Tracker',
  description: 'Job seeker tools for creating a CV and cover letter, checking ATS keywords, organizing applications, and reviewing documents locally.',
};

const tools: Array<{ title: string; href: string; text: string; icon: IconName; note: string }> = [
  { title: 'CV Maker', href: '/cv-maker', text: 'Create a polished CV with reusable profiles, modern templates, document import, and local PDF export.', icon: 'cv', note: 'Build your CV' },
  { title: 'Cover Letter Maker', href: '/cover-letter-maker', text: 'Write a tailored cover letter from the same profile used by your CV, with reviewed wording suggestions.', icon: 'word', note: 'Write a cover letter' },
  { title: 'ATS Keyword Checker', href: '/ats-checker', text: 'Compare your CV with a job advertisement using transparent, browser-local keyword overlap.', icon: 'ats', note: 'Check ATS keywords' },
  { title: 'Application Tracker', href: '/application-tracker', text: 'Organize companies, roles, interviews, offers, and application statuses with search and CSV export.', icon: 'tracker', note: 'Always free · Open tracker' },
  { title: 'Application Review', href: '/application-bundle', text: 'Review your CV and cover letter; download them separately or as a two-document ZIP.', icon: 'zip', note: 'CV + cover-letter ZIP' },
];

export default function JobSeekersHubPage() {
  return (
    <ToolShell eyebrow="JOB SEEKERS HUB" title="Job Seekers Hub" description="Everything for your job search in one place: CV and cover letter creation, ATS keyword analysis, application tracking, separate document downloads, and a two-document ZIP." icon="cv">
      <div className="notice notice-primary job-hub-notice"><strong>Your job search, organized</strong><p className="small">Start with a CV or cover letter, then check keywords and keep every application in one private tracker. The Application Tracker is completely free.</p></div>
      <div className="grid-3 job-hub-grid">
        {tools.map((tool) => (
          <article className="card tool-card" key={tool.href}>
            <div className="tool-card-heading"><span className="tool-icon"><Icon name={tool.icon} /></span><h2>{tool.title}</h2></div>
            <p className="small">{tool.text}</p>
            <Link href={tool.href}>{tool.note} <Icon name="arrow" /></Link>
          </article>
        ))}
      </div>
    </ToolShell>
  );
}
