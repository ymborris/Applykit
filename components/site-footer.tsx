'use client';

import Link from 'next/link';
import { Icon } from '@/components/icons';
import { useRoleNavigation } from '@/lib/use-role-navigation';

export function SiteFooter() {
  const { items } = useRoleNavigation();
  return <footer className="site-footer"><div className="container footer-grid">
    <div><strong>ApplyKit</strong><p>CV Maker, Passport Photo Maker &amp; PDF Tools</p></div>
    <p>Files are processed in your browser whenever a tool is available. No government acceptance is guaranteed.</p>
    <nav aria-label="Footer tools">{items.map((item) => <Link key={item.href} href={item.href}><Icon name={item.icon} />{item.label}</Link>)}</nav>
  </div></footer>;
}
