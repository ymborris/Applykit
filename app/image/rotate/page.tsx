import type { Metadata } from 'next';
import { ImageEditTool } from '@/components/image-edit-tool';
import { ImageToolNav } from '@/components/image-tool-nav';
import { ToolShell } from '@/components/tool-shell';

export const metadata: Metadata = { title: 'Rotate Image' };
export default function ImageRotatePage() {
  return <ToolShell icon="rotate" eyebrow="IMAGE SUITE" title="Rotate an image" description="Rotate locally by quarter turns or any custom angle with directional buttons, a live preview, and mouse control."><ImageToolNav active="/image/rotate" /><ImageEditTool mode="rotate" /></ToolShell>;
}
