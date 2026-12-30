import type { Metadata } from 'next';
import { ToolShell } from '@/components/tool-shell';
import { TranslateDocumentPageTool } from '@/components/translate-text-tool';

export const metadata: Metadata = { title: 'Translate Document', description: 'Review a limited document text preview; full layout translation remains provider-gated.' };

export default function TranslateDocumentPage() {
  return <ToolShell icon="pdf" eyebrow="TRANSLATE / DOCUMENT" title="Translate document" description="Extract and review a limited text preview locally. Full layout-preserving document translation is not enabled yet."><TranslateDocumentPageTool /></ToolShell>;
}
