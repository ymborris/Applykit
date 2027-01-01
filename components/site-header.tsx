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

  const navLinks = items.map((item) => <Link key={item.href} href={item.href} className={`${item.className ?? ''} ${pathname === item.href ? 'active' : ''}`.trim()}><Icon name={item.icon} /><span>{item.label}</span></Link>);

  return <header className="site-header">
    <div className="container header-inner">
      <Link href="/" className="brand" aria-label="ApplyKit home">
        <span className="brand-mark" aria-hidden="true">{logoUrl ? <img src={logoUrl} alt="" /> : <Icon name="logo" />}</span><span>ApplyKit</span>
      </Link>
      <nav className="main-nav" aria-label="Main navigation">{navLinks}</nav>
      <div className="header-actions">
        <Link href="/pricing" className="header-pricing">Pricing</Link>
        <button className="mobile-menu-button" type="button" aria-label={menuOpen ? 'Close options menu' : 'Open options menu'} aria-expanded={menuOpen} aria-controls="site-options-navigation" onClick={() => setMenuOpen((open) => !open)}><Icon name={menuOpen ? 'close' : 'menu'} /><span className="options-label">Options</span></button>
      </div>
    </div>
    {menuOpen ? <nav className="mobile-nav container" id="site-options-navigation" aria-label="Site navigation">{navLinks}</nav> : null}
    {menuOpen ? <nav className="header-options-panel" aria-label="Site options">{navLinks}</nav> : null}
  </header>;
}
