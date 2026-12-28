import type { Metadata } from 'next';
import Link from 'next/link';
import { PdfTool } from '@/components/pdf-tool';
import { ToolShell } from '@/components/tool-shell';

export const metadata: Metadata = { title: 'Image to PDF' };

export default function ImageToPdfPage() {
  return <ToolShell eyebrow="PDF SUITE" title="Image to PDF" description="Combine one or more images into a PDF without uploading them."><div className="tool-tabs"><Link className="active" href="/image-to-pdf">Image to PDF</Link><Link href="/pdf/merge">Merge</Link><Link href="/pdf/split">Split / extract</Link><Link href="/pdf/compress">Rewrite PDF</Link></div><PdfTool mode="images" /></ToolShell>;
}
