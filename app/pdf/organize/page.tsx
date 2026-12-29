import type { Metadata } from 'next';
import { PdfEditTool } from '@/components/pdf-edit-tool';
import { ToolShell } from '@/components/tool-shell';

export const metadata: Metadata = { title: 'Organize PDF pages' };
export default function OrganizePdfPage() {
  return <ToolShell eyebrow="PDF SUITE" title="Organize PDF pages" description="Reorder, remove, rotate, and insert blank pages in your browser."><PdfEditTool mode="organize" /></ToolShell>;
}
