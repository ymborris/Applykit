import type { Metadata } from 'next';
import { PdfUtilityTool } from '@/components/pdf-utility-tool';
import { ToolShell } from '@/components/tool-shell';

export const metadata: Metadata = { title: 'PDF to Word' };

export default function PdfWordPage() {
  return <ToolShell icon="word" eyebrow="PDF SUITE / PHASE 2" title="PDF to Word" description="Convert selectable PDF text into an editable Word document locally."><PdfUtilityTool mode="word" /></ToolShell>;
}
