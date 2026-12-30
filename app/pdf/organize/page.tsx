import type { Metadata } from 'next';
import { PdfEditTool } from '@/components/pdf-edit-tool';
import { ToolShell } from '@/components/tool-shell';

export const metadata: Metadata = { title: 'Rearrange and organize PDF pages' };
export default function OrganizePdfPage() {
  return <ToolShell icon="organize" eyebrow="PDF SUITE" title="Rearrange PDF pages" description="Drag thumbnails or click chronology controls to reorder pages, choose pages to keep, rotate, and insert blank pages in your browser."><PdfEditTool mode="organize" /></ToolShell>;
}
