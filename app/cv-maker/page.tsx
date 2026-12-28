import type { Metadata } from 'next';
import { DocumentEditor } from '@/components/document-editor';
import { ToolShell } from '@/components/tool-shell';

export const metadata: Metadata = { title: 'CV Maker' };

export default function CvMakerPage() {
  return <ToolShell eyebrow="JOB HUNT" title="CV maker" description="Create a CV from a locally saved profile and download it as a PDF."><DocumentEditor mode="cv" /></ToolShell>;
}
