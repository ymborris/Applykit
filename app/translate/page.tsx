import type { Metadata } from 'next';
import { ToolShell } from '@/components/tool-shell';
import { TranslateTextTool } from '@/components/translate-text-tool';

export const metadata: Metadata = { title: 'Translate & Text', description: 'Translate text with Unicode block pricing, protected terms, and a gated provider workflow.' };

export default function TranslatePage() {
  return <ToolShell icon="pdf" eyebrow="TRANSLATE / TEXT" title="Translate & Text" description="Review source text and protected terms before translation. Free allowances and paid provider activation are enforced separately."><TranslateTextTool /></ToolShell>;
}
