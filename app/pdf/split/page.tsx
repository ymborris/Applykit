import type { Metadata } from 'next';
import Link from 'next/link';
import { PdfTool } from '@/components/pdf-tool';
import { ToolShell } from '@/components/tool-shell';

export const metadata: Metadata = { title: 'Split PDF' };

export default function SplitPdfPage() {
  return <ToolShell eyebrow="PDF SUITE" title="Split or extract PDF pages" description="Create a new PDF containing only the pages you select."><div className="tool-tabs"><Link href="/image-to-pdf">Image to PDF</Link><Link href="/pdf/merge">Merge</Link><Link className="active" href="/pdf/split">Split / extract</Link><Link href="/pdf/compress">Rewrite PDF</Link></div><PdfTool mode="split" /></ToolShell>;
}
