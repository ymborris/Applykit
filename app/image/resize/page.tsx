import type { Metadata } from 'next';
import { ImageTool } from '@/components/image-tool';
import { ImageToolNav } from '@/components/image-tool-nav';
import { ToolShell } from '@/components/tool-shell';

export const metadata: Metadata = { title: 'Image Resize' };

export default function ImageResizePage() {
  return <ToolShell icon="image" eyebrow="IMAGE SUITE" title="Resize & crop with explicit dimensions" description="Set exact pixel dimensions or keep the original aspect ratio. No upload is required."><ImageToolNav active="/image/resize" /><ImageTool mode="resize" /></ToolShell>;
}
