import type { Metadata } from 'next';
import { AtsChecker } from '@/components/ats-checker';
import { JobSeekersNav } from '@/components/job-seekers-nav';
import { ToolShell } from '@/components/tool-shell';

export const metadata: Metadata = { title: 'ATS Keyword Checker — Job Seekers Hub' };

export default function AtsCheckerPage() {
  return <ToolShell eyebrow="JOB SEEKERS HUB" title="ATS keyword checker" description="Compare your CV with a job advertisement using transparent, browser-local keyword analysis." icon="ats"><JobSeekersNav /><AtsChecker /></ToolShell>;
}
