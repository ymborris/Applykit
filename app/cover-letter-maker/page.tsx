import type { Metadata } from 'next';
import { DocumentEditor } from '@/components/document-editor';
import { JobSeekersNav } from '@/components/job-seekers-nav';
import { ToolShell } from '@/components/tool-shell';

export const metadata: Metadata = { title: 'Cover Letter Maker — Job Seekers Hub' };

export default function CoverLetterMakerPage() {
  return <ToolShell eyebrow="JOB SEEKERS HUB" title="Cover letter maker" description="Write a cover letter from the same local profile used by your CV, with optional reviewed AI wording." icon="word"><JobSeekersNav /><DocumentEditor mode="cover-letter" /></ToolShell>;
}
