import type { Metadata } from 'next';
import { PdfEditTool } from '@/components/pdf-edit-tool';
import { ToolShell } from '@/components/tool-shell';

export const metadata: Metadata = { title: 'Add PDF watermark' };
export default function WatermarkPdfPage() {
  return <ToolShell icon="watermark" eyebrow="PDF SUITE" title="Add PDF watermark" description="Add a customizable visible text watermark to every PDF page locally."><PdfEditTool mode="watermark" /></ToolShell>;
}
