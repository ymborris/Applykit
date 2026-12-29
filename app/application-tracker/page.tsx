import type { Metadata } from 'next';
import { ApplicationTracker } from '@/components/application-tracker';
import { ToolShell } from '@/components/tool-shell';

export const metadata: Metadata = { title: 'Application Tracker' };

export default function ApplicationTrackerPage() {
  return <ToolShell eyebrow="JOB HUNT / PHASE 3" title="Application tracker" description="Keep your job-search pipeline organized with a private, browser-local tracker."><ApplicationTracker /></ToolShell>;
}
