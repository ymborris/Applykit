import type { Metadata } from 'next';
import Link from 'next/link';
import { ToolShell } from '@/components/tool-shell';

export const metadata: Metadata = { title: 'Legacy Translate PDF — use Translate & Text' };

export default function LegacyTranslatePdfPage() {
  return <ToolShell icon="pdf" eyebrow="PDF / TRANSLATE" title="Legacy Translate PDF" description="The standalone page-based Translate PDF product is retired for new reservations."><div className="notice notice-warning"><strong>Use the unified Translate & Text hub</strong><p>New text translation uses Unicode source-character blocks. Existing legacy records are not offered for new paid export reservations.</p><p><Link className="button button-primary" href="/translate">Open Translate & Text</Link></p></div></ToolShell>;
}
