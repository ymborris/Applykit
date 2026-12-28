import type { Metadata } from 'next';
import Link from 'next/link';
import { SupabaseAuth } from '@/components/supabase-auth';
import { ToolShell } from '@/components/tool-shell';

export const metadata: Metadata = { title: 'Account' };

export default function AccountPage() {
  return <ToolShell eyebrow="ACCOUNT" title="Account & profile" description="Use optional Supabase auth for an account, or continue with browser-local tools."><div className="grid-2"><section className="card auth-panel"><h2>Sign in or create an account</h2><SupabaseAuth /></section><section className="card"><h2>Local profile</h2><p>Your CV and cover-letter details are stored only in this browser when you save them locally.</p><div className="inline-actions"><Link className="button button-secondary" href="/cv-maker">Open CV maker</Link><Link className="button button-secondary" href="/admin/hosting">Admin control center</Link></div><div className="divider" /><p className="small muted">No cloud document sync or payment history is enabled in this local build. For owner setup, create or sign in to the ApplyKit project account; its auth UUID must then be assigned the owner role.</p></section></div></ToolShell>;
}
