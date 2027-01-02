import type { Metadata } from 'next';
import { DocumentConversionTool } from '@/components/document-conversion-tool';
import { ToolShell } from '@/components/tool-shell';

export const metadata: Metadata = { title: 'Word to PDF' };

export default function WordToPdfPage() {
  return <ToolShell eyebrow="DOCUMENT CONVERSION" title="Word to PDF" description="Convert a DOCX file to a readable PDF locally, with a clear review step for simplified layout." icon="pdf"><DocumentConversionTool mode="word-pdf" /></ToolShell>;
}
