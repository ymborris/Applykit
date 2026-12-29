import type { Metadata } from 'next';
import { DocumentConversionTool } from '@/components/document-conversion-tool';
import { ToolShell } from '@/components/tool-shell';

export const metadata: Metadata = { title: 'Image to Word' };

export default function ImageToWordPage() {
  return <ToolShell eyebrow="DOCUMENT CONVERSION" title="Image to Word" description="Embed images in an editable DOCX document without uploading them." icon="image"><DocumentConversionTool mode="image-word" /></ToolShell>;
}
