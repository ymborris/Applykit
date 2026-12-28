import type { Metadata } from 'next';
import Link from 'next/link';
import { PdfTool } from '@/components/pdf-tool';
import { ToolShell } from '@/components/tool-shell';

export const metadata: Metadata = { title: 'Merge PDFs' };

export default function MergePdfPage() {
  return <ToolShell eyebrow="PDF SUITE" title="Merge PDFs" description="Combine multiple PDF files in the order you choose."><div className="tool-tabs"><Link href="/image-to-pdf">Image to PDF</Link><Link className="active" href="/pdf/merge">Merge</Link><Link href="/pdf/split">Split / extract</Link><Link href="/pdf/compress">Rewrite PDF</Link></div><PdfTool mode="merge" /></ToolShell>;
}
