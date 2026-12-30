import type { Metadata } from 'next';
import { AdminPanel } from '@/components/admin-panel';
import { ToolShell } from '@/components/tool-shell';

export const metadata: Metadata = { title: 'Admin Control Center' };

export default function AdminHostingPage() {
  return <ToolShell icon="shield" eyebrow="OWNER / ADMIN" title="ApplyKit control center" description="Private platform access, catalog visibility, hosting snapshots, and owner role management."><AdminPanel /></ToolShell>;
}
