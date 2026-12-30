import type { Metadata } from 'next';
import { ToolShell } from '@/components/tool-shell';
import { TranslateTextTool } from '@/components/translate-text-tool';

export const metadata: Metadata = { title: 'Translate Text', description: 'Translate pasted text with glossary and do-not-translate protections.' };

export default function TranslateTextPage() {
  return <ToolShell icon="pdf" eyebrow="TRANSLATE / TEXT" title="Translate text" description="Paste source text, review the character-block quote, and choose free or authorized output."><TranslateTextTool initialMode="text" /></ToolShell>;
}
