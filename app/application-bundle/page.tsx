import type { Metadata } from 'next';
import { ApplicationBundle } from '@/components/application-bundle';
import { JobSeekersNav } from '@/components/job-seekers-nav';
import { ToolShell } from '@/components/tool-shell';

export const metadata: Metadata = { title: 'CV + Cover Letter ZIP — Application Review' };

export default function ApplicationBundlePage() {
  return <ToolShell icon="zip" eyebrow="JOB SEEKERS HUB" title="Application review" description="Review your CV and cover letter for free, then download them separately or as a two-document ZIP with one atomic entitlement check."><JobSeekersNav /><ApplicationBundle /></ToolShell>;
}
