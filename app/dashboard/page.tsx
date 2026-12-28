import type { Metadata } from 'next';
import Link from 'next/link';
import { ToolShell } from '@/components/tool-shell';

export const metadata: Metadata = { title: 'Dashboard' };

const tools = [
  { href: '/cv-maker', title: 'CV maker', text: 'Create a CV from your local profile.' },
  { href: '/cover-letter-maker', title: 'Cover letter', text: 'Write a letter for a specific role.' },
  { href: '/image-to-pdf', title: 'PDF tools', text: 'Create, merge, extract, or rewrite PDFs.' },
  { href: '/passport-photo-maker', title: 'Passport photo', text: 'Check worldwide catalog status.' },
];

export default function DashboardPage() {
  return <ToolShell eyebrow="ACCOUNT" title="Dashboard" description="Your local tool shortcuts and account status."><div className="notice notice-primary"><strong>Cloud documents are not enabled yet</strong><p className="small">This local build does not show fake saved documents, purchases, or credit balances. Connect Supabase and complete the approved data/RLS migration before enabling cloud sync.</p></div><div className="grid-2" style={{ marginTop: 20 }}>{tools.map((tool) => <article className="card" key={tool.href}><h3>{tool.title}</h3><p>{tool.text}</p><Link href={tool.href}>Open tool →</Link></article>)}</div></ToolShell>;
}
