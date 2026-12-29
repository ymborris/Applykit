import type { Metadata } from 'next';
import { DocumentEditor } from '@/components/document-editor';
import { ToolShell } from '@/components/tool-shell';

export const metadata: Metadata = { title: 'CV Maker' };

export default function CvMakerPage() {
  return <ToolShell eyebrow="JOB HUNT" title="CV maker" description="Create a polished CV from a locally saved profile, with optional reviewed AI wording and local document import." icon="cv"><DocumentEditor mode="cv" /></ToolShell>;
}
