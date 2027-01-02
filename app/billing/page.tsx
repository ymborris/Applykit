import type { Metadata } from 'next';
import { BillingPanel } from '@/components/billing-panel';
import { ToolShell } from '@/components/tool-shell';

export const metadata: Metadata = { title: 'Billing & purchases' };

export default function BillingPage() {
  return <ToolShell icon="billing" eyebrow="ACCOUNT / BILLING" title="Billing & purchase management" description="Manage ApplyKit purchases, credits, and fixed-term entitlements. PayPal sandbox orders are one-time tests with no auto-renew; live payments remain separately gated."><BillingPanel /></ToolShell>;
}
