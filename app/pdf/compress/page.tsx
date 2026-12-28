import type { Metadata } from 'next';
import Link from 'next/link';
import { PdfTool } from '@/components/pdf-tool';
import { ToolShell } from '@/components/tool-shell';

export const metadata: Metadata = { title: 'Rewrite PDF' };

export default function CompressPdfPage() {
  return <ToolShell eyebrow="PDF SUITE" title="Rewrite a PDF" description="Rewrite PDF structure in your browser and compare the resulting file size."><div className="tool-tabs"><Link href="/image-to-pdf">Image to PDF</Link><Link href="/pdf/merge">Merge</Link><Link href="/pdf/split">Split / extract</Link><Link className="active" href="/pdf/compress">Rewrite PDF</Link></div><PdfTool mode="compress" /></ToolShell>;
}
