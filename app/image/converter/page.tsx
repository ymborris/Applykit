import type { Metadata } from 'next';
import { ImageTool } from '@/components/image-tool';
import { ImageToolNav } from '@/components/image-tool-nav';
import { ToolShell } from '@/components/tool-shell';

export const metadata: Metadata = { title: 'Image Converter' };

export default function ImageConverterPage() {
  return <ToolShell icon="image" eyebrow="IMAGE SUITE" title="Image converter" description="Convert images between common formats entirely in your browser."><ImageToolNav active="/image/converter" /><ImageTool mode="convert" /></ToolShell>;
}
