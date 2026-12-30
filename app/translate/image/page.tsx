import type { Metadata } from 'next';
import { ToolShell } from '@/components/tool-shell';
import { TranslateImagePageTool } from '@/components/translate-text-tool';

export const metadata: Metadata = { title: 'Translate Image', description: 'Review locally extracted image text with a limited account-gated preview.' };

export default function TranslateImagePage() {
  return <ToolShell icon="pdf" eyebrow="TRANSLATE / IMAGE" title="Translate image text" description="Use local text extraction for a limited preview. Full image translation remains locked pending provider and layout review."><TranslateImagePageTool /></ToolShell>;
}
