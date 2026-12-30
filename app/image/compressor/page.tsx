import type { Metadata } from 'next';
import { ImageTool } from '@/components/image-tool';
import { ImageToolNav } from '@/components/image-tool-nav';
import { ToolShell } from '@/components/tool-shell';

export const metadata: Metadata = { title: 'Image Compressor' };

export default function ImageCompressorPage() {
  return <ToolShell icon="image" eyebrow="IMAGE SUITE" title="Compress an image" description="Reduce JPEG size with quality and optional target-size controls, locally on your device."><ImageToolNav active="/image/compressor" /><ImageTool mode="compress" /></ToolShell>;
}
