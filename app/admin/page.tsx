import type { Metadata } from 'next';
import { AdminPanel } from '@/components/admin-panel';
import { ToolShell } from '@/components/tool-shell';

export const metadata: Metadata = { title: 'Admin' };

export default function AdminPage() {
  return <ToolShell icon="shield" eyebrow="OWNER / ADMIN" title="ApplyKit admin" description="Founder registration, private platform access, catalog visibility, and owner role management."><AdminPanel /></ToolShell>;
}
