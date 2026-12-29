import type { Metadata } from 'next';
import { BrandKit } from '@/components/brand-kit';
import { ToolShell } from '@/components/tool-shell';

export const metadata: Metadata = { title: 'Brand Kit' };

export default function BrandKitPage() {
  return <ToolShell eyebrow="SELLER STUDIO / PHASE 3" title="Brand Kit" description="Package your own brand details, colors, CSS, and optional logo into a local ZIP."><BrandKit /></ToolShell>;
}
