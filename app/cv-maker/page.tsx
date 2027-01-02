import type { Metadata } from 'next';
import { DocumentEditor } from '@/components/document-editor';
import { JobSeekersNav } from '@/components/job-seekers-nav';
import { ToolShell } from '@/components/tool-shell';

export const metadata: Metadata = { title: 'CV Maker — Job Seekers Hub' };

export default function CvMakerPage() {
  return <ToolShell eyebrow="JOB SEEKERS HUB" title="CV maker" description="Create a polished CV from a locally saved profile, with optional reviewed AI wording and local document import." icon="cv"><JobSeekersNav /><DocumentEditor mode="cv" /></ToolShell>;
}
