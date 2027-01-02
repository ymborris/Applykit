import type { Metadata } from 'next';
import { PdfTool } from '@/components/pdf-tool';
import { ToolShell } from '@/components/tool-shell';

export const metadata: Metadata = { title: 'Rewrite PDF' };

export default function CompressPdfPage() {
  return <ToolShell icon="compress" eyebrow="PDF SUITE" title="Rewrite a PDF" description="Rewrite PDF structure in your browser and compare the resulting file size."><PdfTool mode="compress" /></ToolShell>;
}
