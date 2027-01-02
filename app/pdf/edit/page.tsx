import type { Metadata } from 'next';
import { PdfTextEditorTool } from '@/components/pdf-text-editor-tool';
import { ToolShell } from '@/components/tool-shell';

export const metadata: Metadata = { title: 'Edit PDF — text-based PDFs' };

export default function EditPdfPage() {
  return <ToolShell icon="pdf" eyebrow="PDF / TEXT EDITOR" title="Edit PDF text" description="Edit selectable text in text-based PDFs locally. Image-only PDFs are blocked without charge and directed to OCR."><PdfTextEditorTool /></ToolShell>;
}
