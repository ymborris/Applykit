import type { Metadata } from 'next';
import Link from 'next/link';
import { ToolShell } from '@/components/tool-shell';

export const metadata: Metadata = { title: 'Background Remover' };

export default function BackgroundRemoverPage() {
  return <ToolShell eyebrow="IMAGE SUITE" title="Background remover" description="On-device background removal is intentionally disabled until the model quality and license spike is complete."><div className="card"><div className="notice notice-warning"><strong>Phase 0 gate</strong><p className="small">No background-removal model is approved for the MVP yet. This page does not send images to an AI service or simulate a result.</p></div><Link className="button button-secondary" href="https://github.com/ymborris/Applykit/blob/arena/cb5f7dbd-applykit/docs/BUILD_SPEC.md">Read the build specification</Link></div></ToolShell>;
}
