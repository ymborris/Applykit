import type { Metadata } from 'next';
import Link from 'next/link';
import { ToolShell } from '@/components/tool-shell';
import { FreeToolsCatalog } from '@/components/free-tools-catalog';

export const metadata: Metadata = { title: 'Dashboard' };

const tools = [
  { href: '/cv-maker', title: 'CV maker', text: 'Create a CV from your local profile.' },
  { href: '/cover-letter-maker', title: 'Cover letter', text: 'Write a letter for a specific role.' },
  { href: '/image-to-pdf', title: 'PDF tools', text: 'Create, merge, extract, OCR, protect, or sign PDFs.' },
  { href: '/application-bundle', title: 'Application review', text: 'Review your CV and cover letter, then download them separately or as a two-document ZIP.' },
  { href: '/ats-checker', title: 'ATS keyword checker', text: 'Review CV and job-ad keyword overlap.' },
  { href: '/application-tracker', title: 'Application tracker', text: 'Manage a private local job pipeline.' },
  { href: '/seller/studio', title: 'Seller Studio', text: 'Create listing packs and user-owned mockups.' },
  { href: '/brand-kit', title: 'Brand Kit', text: 'Export your own brand assets and CSS.' },
  { href: '/passport-photo-maker', title: 'Passport photo', text: 'Check worldwide catalog status.' },
];

export default function DashboardPage() {
  return <ToolShell icon="dashboard" eyebrow="ACCOUNT" title="Dashboard" description="Your local tool shortcuts and account status."><div className="notice notice-primary"><strong>Local tools and cloud records are separate</strong><p className="small">The tracker and Brand Kit use this browser only. Cloud documents, purchases, and credit balances are not simulated; connect the approved Supabase data/RLS path before enabling cloud sync.</p></div><div className="grid-2" style={{ marginTop: 20 }}>{tools.map((tool) => <article className="card" key={tool.href}><h3>{tool.title}</h3><p>{tool.text}</p><Link href={tool.href}>Open tool →</Link></article>)}</div><div style={{ marginTop: 28 }}><FreeToolsCatalog compact /></div></ToolShell>;
}
