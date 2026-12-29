import type { Metadata } from 'next';
import { ApplicationBundle } from '@/components/application-bundle';
import { ToolShell } from '@/components/tool-shell';

export const metadata: Metadata = { title: 'Application Bundle' };

export default function ApplicationBundlePage() {
  return <ToolShell eyebrow="JOB HUNT" title="Application bundle" description="Package your CV, cover letter, and explicitly selected photos into one browser-local ZIP."><ApplicationBundle /></ToolShell>;
}
