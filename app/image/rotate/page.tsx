import type { Metadata } from 'next';
import { ImageEditTool } from '@/components/image-edit-tool';
import { ImageToolNav } from '@/components/image-tool-nav';
import { ToolShell } from '@/components/tool-shell';

export const metadata: Metadata = { title: 'Rotate Image' };
export default function ImageRotatePage() {
  return <ToolShell eyebrow="IMAGE SUITE" title="Rotate an image" description="Rotate images locally by 90, 180, or 270 degrees."><ImageToolNav active="/image/rotate" /><ImageEditTool mode="rotate" /></ToolShell>;
}
