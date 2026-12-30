import type { Metadata } from 'next';
import { PdfEditTool } from '@/components/pdf-edit-tool';
import { ToolShell } from '@/components/tool-shell';

export const metadata: Metadata = { title: 'Add PDF page numbers' };
export default function PageNumbersPdfPage() {
  return <ToolShell icon="pageNumbers" eyebrow="PDF SUITE" title="Add page numbers" description="Number PDF pages locally with configurable position and typography."><PdfEditTool mode="page-numbers" /></ToolShell>;
}
