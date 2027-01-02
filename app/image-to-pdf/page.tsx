import type { Metadata } from 'next';
import { PdfTool } from '@/components/pdf-tool';
import { ToolShell } from '@/components/tool-shell';

export const metadata: Metadata = { title: 'Image to PDF' };

export default function ImageToPdfPage() {
  return <ToolShell icon="pdf" eyebrow="PDF SUITE" title="Image to PDF" description="Combine one or more images into a PDF without uploading them."><PdfTool mode="images" /></ToolShell>;
}
