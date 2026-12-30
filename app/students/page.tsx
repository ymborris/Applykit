import type { Metadata } from 'next';
import { StudentsHub } from '@/components/students-hub';
import { ToolShell } from '@/components/tool-shell';

export const metadata: Metadata = { title: 'Students Hub — free study tools' };

export default function StudentsPage() {
  return <ToolShell icon="account" eyebrow="STUDENTS HUB" title="Students Hub" description="Free grammar, citation, summarization, outline, preview, flashcard, practice, and planning tools. Provider-based AI features remain locked pending measured-cost spikes."><StudentsHub /></ToolShell>;
}
