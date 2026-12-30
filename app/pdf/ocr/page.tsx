import type { Metadata } from 'next';
import { PdfOcrTool } from '@/components/pdf-ocr-tool';
import { ToolShell } from '@/components/tool-shell';

export const metadata: Metadata = { title: 'PDF OCR — Scanned PDF to Text' };

export default function PdfOcrPage() {
  return <ToolShell icon="ocr" eyebrow="PDF SUITE / PHASE 2" title="PDF OCR" description="Turn scanned PDF pages or images into editable text with browser-local OCR."><PdfOcrTool /></ToolShell>;
}
