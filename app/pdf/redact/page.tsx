import type { Metadata } from 'next';
import { PdfEditTool } from '@/components/pdf-edit-tool';
import { ToolShell } from '@/components/tool-shell';

export const metadata: Metadata = { title: 'Permanently Redact PDF' };
export default function RedactPdfPage() {
  return <ToolShell icon="redact" eyebrow="PDF SUITE" title="Permanently redact PDF" description="Create a new image-only PDF with selected areas covered; your original file stays unchanged."><PdfEditTool mode="redact" /></ToolShell>;
}
