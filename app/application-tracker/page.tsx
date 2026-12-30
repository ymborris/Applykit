import type { Metadata } from 'next';
import { ApplicationTracker } from '@/components/application-tracker';
import { JobSeekersNav } from '@/components/job-seekers-nav';
import { ToolShell } from '@/components/tool-shell';

export const metadata: Metadata = { title: 'Application Tracker — Job Seekers Hub' };

export default function ApplicationTrackerPage() {
  return <ToolShell eyebrow="JOB SEEKERS HUB" title="Application tracker" description="Keep your job-search pipeline organized with a private, browser-local tracker. This tracker is completely free." icon="tracker"><JobSeekersNav /><ApplicationTracker /></ToolShell>;
}
