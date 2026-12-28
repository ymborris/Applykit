import type { Metadata } from 'next';
import { ToolShell } from '@/components/tool-shell';

export const metadata: Metadata = { title: 'Billing' };

export default function BillingPage() {
  return <ToolShell eyebrow="ACCOUNT" title="Billing & credits" description="Payments are disabled in this local build."><div className="card"><div className="notice notice-primary"><strong>No checkout or card data is configured</strong><p className="small">No payment provider, KYC application, purchase, or credit charge is enabled. Production billing requires the approved processor and webhook path.</p></div></div></ToolShell>;
}
