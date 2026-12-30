import type { Metadata } from 'next';
import { ImageEditTool } from '@/components/image-edit-tool';
import { ImageToolNav } from '@/components/image-tool-nav';
import { ToolShell } from '@/components/tool-shell';

export const metadata: Metadata = { title: 'Crop Image' };
export default function ImageCropPage() {
  return <ToolShell icon="crop" eyebrow="IMAGE SUITE" title="Crop an image" description="Use numeric, draggable box, or highlight crop with presets and custom aspect ratios entirely in your browser."><ImageToolNav active="/image/crop" /><ImageEditTool mode="crop" /></ToolShell>;
}
