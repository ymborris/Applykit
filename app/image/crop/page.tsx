import type { Metadata } from 'next';
import { ImageEditTool } from '@/components/image-edit-tool';
import { ImageToolNav } from '@/components/image-tool-nav';
import { ToolShell } from '@/components/tool-shell';

export const metadata: Metadata = { title: 'Crop Image' };
export default function ImageCropPage() {
  return <ToolShell eyebrow="IMAGE SUITE" title="Crop an image" description="Crop with free or common aspect ratios entirely in your browser."><ImageToolNav active="/image/crop" /><ImageEditTool mode="crop" /></ToolShell>;
}
