import type { Metadata } from 'next';
import { BillingPanel } from '@/components/billing-panel';
import { ToolShell } from '@/components/tool-shell';

export const metadata: Metadata = { title: 'Billing & purchases' };

export default function BillingPage() {
  return <ToolShell eyebrow="ACCOUNT / BILLING" title="Billing & purchase management" description="Manage your ApplyKit purchases, credits, and entitlements. Sandbox testing never makes a real charge."><BillingPanel /></ToolShell>;
}
