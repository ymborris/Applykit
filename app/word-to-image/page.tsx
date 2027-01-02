import type { Metadata } from 'next';
import { DocumentConversionTool } from '@/components/document-conversion-tool';
import { ToolShell } from '@/components/tool-shell';

export const metadata: Metadata = { title: 'Word to Image' };

export default function WordToImagePage() {
  return <ToolShell eyebrow="DOCUMENT CONVERSION" title="Word to Image" description="Create page images from a simplified local rendering of a DOCX file." icon="image"><DocumentConversionTool mode="word-image" /></ToolShell>;
}
