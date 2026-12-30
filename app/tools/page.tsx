import type { Metadata } from 'next';
import { FreeToolsCatalog } from '@/components/free-tools-catalog';
import { ToolShell } from '@/components/tool-shell';

export const metadata: Metadata = {
  title: 'Free Tools',
  description: 'Browse ApplyKit free PDF, image, job-search, student, seller, and Translate & Text tools.',
};

export default function ToolsPage() {
  return <ToolShell icon="grid" eyebrow="FREE TOOLS" title="Free tools directory" description="One grouped directory for every free ApplyKit utility. Open a tool to start; paid exports remain separately authorized."><FreeToolsCatalog compact /></ToolShell>;
}
