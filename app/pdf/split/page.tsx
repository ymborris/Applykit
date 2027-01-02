import type { Metadata } from 'next';
import { PdfTool } from '@/components/pdf-tool';
import { ToolShell } from '@/components/tool-shell';

export const metadata: Metadata = { title: 'Split PDF' };

export default function SplitPdfPage() {
  return <ToolShell icon="split" eyebrow="PDF SUITE" title="Split or extract PDF pages" description="Create a new PDF containing only the pages you select."><PdfTool mode="split" /></ToolShell>;
}
