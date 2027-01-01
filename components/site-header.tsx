'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Icon } from '@/components/icons';
import { useRoleNavigation } from '@/lib/use-role-navigation';

export function SiteHeader({ logoUrl }: { logoUrl?: string }) {
  const pathname = usePathname();
  const { items } = useRoleNavigation();
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => { setMenuOpen(false); }, [pathname]);

  const navLink = (item: (typeof items)[number]) => <Link key={item.href} href={item.href} className={`${item.className ?? ''} ${pathname === item.href ? 'active' : ''}`.trim()}><Icon name={item.icon} /><span>{item.label}</span></Link>;
  // Professional header pattern (top-site convention): a short primary bar
  // that always fits, with Pricing + Options fixed on the right; every other
  // destination stays reachable through the Options panel.
  const primaryLinks = items.filter((item) => item.primary).map(navLink);
  const allLinks = items.map(navLink);
  // The desktop Options panel lists ONLY what is not already visible in the
  // bar; Pricing is always shown as its own chip, so it never appears here.
  // The small-screen menu keeps the full list.
  const panelLinks = items.filter((item) => !item.primary && item.href !== '/pricing').map(navLink);

  return <header className="site-header">
    <div className="container header-inner">
      <Link href="/" className="brand" aria-label="ApplyKit home">
        <span className="brand-mark" aria-hidden="true">{logoUrl ? <img src={logoUrl} alt="" /> : <Icon name="logo" />}</span><span>ApplyKit</span>
      </Link>
      <nav className="main-nav" aria-label="Main navigation">{primaryLinks}</nav>
      <div className="header-actions">
        <Link href="/pricing" className="header-pricing">Pricing</Link>
        <button className="mobile-menu-button" type="button" aria-label={menuOpen ? 'Close options menu' : 'Open options menu'} aria-expanded={menuOpen} aria-controls="site-options-navigation" onClick={() => setMenuOpen((open) => !open)}><Icon name={menuOpen ? 'close' : 'menu'} /><span className="options-label">Options</span></button>
      </div>
    </div>
    {menuOpen ? <nav className="mobile-nav container" id="site-options-navigation" aria-label="Site navigation">{allLinks}</nav> : null}
    {menuOpen ? <nav className="header-options-panel" aria-label="Site options">{panelLinks}</nav> : null}
  </header>;
}
