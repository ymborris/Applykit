import type { Metadata } from 'next';
import { DocumentEditor } from '@/components/document-editor';
import { ToolShell } from '@/components/tool-shell';

export const metadata: Metadata = { title: 'Cover Letter Maker' };

export default function CoverLetterMakerPage() {
  return <ToolShell eyebrow="JOB HUNT" title="Cover letter maker" description="Write a cover letter from the same local profile used by your CV."><DocumentEditor mode="cover-letter" /></ToolShell>;
}
