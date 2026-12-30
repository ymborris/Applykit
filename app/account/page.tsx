import type { Metadata } from 'next';
import Link from 'next/link';
import { AccountOverview } from '@/components/account-overview';
import { SupabaseAuth } from '@/components/supabase-auth';
import { ToolShell } from '@/components/tool-shell';

export const metadata: Metadata = { title: 'Account' };

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ next?: string; product?: string }> }) {
  const params = await searchParams;
  const requestedNext = typeof params.next === 'string' ? params.next : '/account';
  const redirectPath = requestedNext.startsWith('/') && !requestedNext.startsWith('//') ? requestedNext : '/account';
  return (
    <ToolShell icon="account" eyebrow="ACCOUNT" title="Account & profile" description="Create an ApplyKit account for your profile, purchase history, and entitlements, or continue with browser-local tools.">
      <div className="grid-2">
        <section className="card auth-panel">
          <h2>Sign in or create an account</h2>
          <SupabaseAuth redirectPath={redirectPath} />
        </section>
        <section className="card">
          <h2>Your ApplyKit account</h2>
          <p>Visitors can create their own account with email. Account records stay in the separate ApplyKit Supabase project; MarketLift is not used.</p>
          <div className="inline-actions">
            <Link className="button button-secondary" href="/cv-maker">Open CV maker</Link>
            <Link className="button button-secondary" href="/billing">Billing &amp; credits</Link>
            <Link className="button button-secondary" href="/admin">Admin sign in / control center</Link>
          </div>
          <div className="divider" />
          <p className="small muted">CV and cover-letter details remain browser-local unless you explicitly save them. Live checkout and payment processing are not enabled; sandbox testing is available on the Billing page when the server payment configuration is present. The account overview below only shows real records returned by ApplyKit’s RLS-protected tables.</p>
        </section>
      </div>
      <AccountOverview />
    </ToolShell>
  );
}
