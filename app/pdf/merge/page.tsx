import type { Metadata } from 'next';
import { PdfTool } from '@/components/pdf-tool';
import { ToolShell } from '@/components/tool-shell';

export const metadata: Metadata = { title: 'Merge PDFs' };

export default function MergePdfPage() {
  return <ToolShell icon="merge" eyebrow="PDF SUITE" title="Merge PDFs" description="Combine multiple PDF files in the order you choose."><PdfTool mode="merge" /></ToolShell>;
}
