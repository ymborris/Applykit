import type { Metadata } from 'next';
import { AtsChecker } from '@/components/ats-checker';
import { ToolShell } from '@/components/tool-shell';

export const metadata: Metadata = { title: 'ATS Checker' };

export default function AtsCheckerPage() {
  return <ToolShell eyebrow="JOB HUNT / PHASE 2" title="ATS keyword checker" description="Compare your CV with a job advertisement using transparent, browser-local keyword analysis."><AtsChecker /></ToolShell>;
}
