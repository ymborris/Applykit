import type { Metadata } from 'next';
import { PdfEditTool } from '@/components/pdf-edit-tool';
import { ToolShell } from '@/components/tool-shell';

export const metadata: Metadata = { title: 'Rotate PDF' };
export default function RotatePdfPage() {
  return <ToolShell icon="rotate" eyebrow="PDF SUITE" title="Rotate PDF" description="Rotate selected pages locally without rasterizing the document."><PdfEditTool mode="rotate" /></ToolShell>;
}
