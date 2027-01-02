'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Icon } from '@/components/icons';
import { useRoleNavigation } from '@/lib/use-role-navigation';

export function SiteHeader({ logoUrl }: { logoUrl?: string }) {
  const pathname = usePathname();
  const { items, session, checked, client } = useRoleNavigation();
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => { setMenuOpen(false); }, [pathname]);

  const navLink = (item: (typeof items)[number]) => <Link key={item.href} href={item.href} className={`${item.className ?? ''} ${pathname === item.href ? 'active' : ''}`.trim()}><Icon name={item.icon} /><span>{item.label}</span></Link>;
  // Professional header pattern (top-site convention): a short primary bar
  // that always fits, with Pricing + Options fixed on the right; every other
  // destination stays reachable through the Options panel.
  const primaryLinks = items.filter((item) => item.primary).map(navLink);
  // The small-screen menu keeps the full navigation list.
  const allLinks = items.map(navLink);

  // The desktop Options panel is a utility menu, not a second navigation:
  // it carries the header features the bar cannot show (sign-in state,
  // billing, sign-out). No page links are duplicated here.
  async function signOut() {
    if (!client) return;
    try {
      await client.auth.signOut();
    } finally {
      window.location.assign('/');
    }
  }
  // Desktop Options panel: the destinations that have no place in the bar
  // (Home, Image Tools, Translate, and Admin for admins), then the account
  // utilities - directly beneath the button, no page links duplicated from
  // the bar, no Pricing (its chip is always visible). Account lives in the
  // utility block ("Account & purchases" / "Sign in"), so it is not repeated
  // as a page link. The small-screen menu keeps the full list.
  const panelLinks = items.filter((item) => !item.primary && item.href !== '/pricing' && item.href !== '/account').map(navLink);
  const panelContent = !checked ? null
    : session ? <>{panelLinks}<div className="header-options-divider" /><Link href="/billing"><Icon name="credits" /><span>Billing &amp; credits</span></Link><Link href="/account"><Icon name="account" /><span>Account &amp; purchases</span></Link><button className="header-signout" type="button" onClick={signOut}><Icon name="close" /><span>Sign out</span></button></>
    : <>{panelLinks}<div className="header-options-divider" /><Link href="/account"><Icon name="account" /><span>Sign in / Create account</span></Link></>;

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
    {menuOpen ? <nav className="header-options-panel" aria-label="Site options">{panelContent}</nav> : null}
  </header>;
}
