import type { Metadata } from 'next';
import Link from 'next/link';
import { AccountOverview } from '@/components/account-overview';
import { SupabaseAuth } from '@/components/supabase-auth';
import { ToolShell } from '@/components/tool-shell';

export const metadata: Metadata = { title: 'Account' };

export default function AccountPage() {
  return (
    <ToolShell eyebrow="ACCOUNT" title="Account & profile" description="Create an ApplyKit account for your profile, purchase history, and entitlements, or continue with browser-local tools.">
      <div className="grid-2">
        <section className="card auth-panel">
          <h2>Sign in or create an account</h2>
          <SupabaseAuth />
        </section>
        <section className="card">
          <h2>Your ApplyKit account</h2>
          <p>Visitors can create their own account with email or Google. Account records stay in the separate ApplyKit Supabase project; MarketLift is not used.</p>
          <div className="inline-actions">
            <Link className="button button-secondary" href="/cv-maker">Open CV maker</Link>
            <Link className="button button-secondary" href="/billing">Billing &amp; credits</Link>
            <Link className="button button-secondary" href="/admin/hosting">Admin control center</Link>
          </div>
          <div className="divider" />
          <p className="small muted">CV and cover-letter details remain browser-local unless you explicitly save them. Checkout and payment processing are not enabled in this local build; the account overview below only shows real records returned by ApplyKit’s RLS-protected tables.</p>
        </section>
      </div>
      <AccountOverview />
    </ToolShell>
  );
}
