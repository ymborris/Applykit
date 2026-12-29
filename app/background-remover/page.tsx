import type { Metadata } from 'next';
import Link from 'next/link';
import { ToolShell } from '@/components/tool-shell';
import { BackgroundRemoverTool } from '@/components/background-remover-tool';

export const metadata: Metadata = { title: 'Background Remover' };

export default function BackgroundRemoverPage() {
  return <ToolShell eyebrow="IMAGE SUITE" title="Background remover" description="Reviewable browser-local auto-crop and manual solid-color background removal; automatic AI subject removal remains gated."><BackgroundRemoverTool /><p className="small muted" style={{ marginTop: 18 }}><Link href="https://github.com/ymborris/Applykit/blob/arena/cb5f7dbd-applykit/docs/BUILD_SPEC.md">Read the build specification and model gate</Link></p></ToolShell>;
}
