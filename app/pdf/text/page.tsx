import type { Metadata } from 'next';
import { PdfUtilityTool } from '@/components/pdf-utility-tool';
import { ToolShell } from '@/components/tool-shell';

export const metadata: Metadata = { title: 'PDF to Text' };

export default function PdfTextPage() {
  return <ToolShell icon="text" eyebrow="PDF SUITE / PHASE 2" title="PDF to text" description="Extract selectable text from a PDF entirely in your browser."><PdfUtilityTool mode="text" /></ToolShell>;
}
