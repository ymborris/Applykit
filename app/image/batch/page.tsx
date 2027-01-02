import type { Metadata } from 'next';
import { ImageEditTool } from '@/components/image-edit-tool';
import { ImageToolNav } from '@/components/image-tool-nav';
import { ToolShell } from '@/components/tool-shell';

export const metadata: Metadata = { title: 'Batch Resize, Crop, Convert & Rotate Images' };
export default function ImageBatchPage() {
  return <ToolShell icon="zip" eyebrow="IMAGE SUITE" title="Batch resize, crop, convert & rotate" description="Process up to 20 images locally and download them together in a ZIP."><ImageToolNav active="/image/batch" /><ImageEditTool mode="batch" /></ToolShell>;
}
