import type { Metadata } from 'next';
import { PdfUtilityTool } from '@/components/pdf-utility-tool';
import { ToolShell } from '@/components/tool-shell';

export const metadata: Metadata = { title: 'PDF to Images' };

export default function PdfImagesPage() {
  return <ToolShell icon="zip" eyebrow="PDF SUITE / PHASE 2" title="PDF to images" description="Render PDF pages as PNG images and download them in a ZIP, entirely in your browser."><PdfUtilityTool mode="images" /></ToolShell>;
}
