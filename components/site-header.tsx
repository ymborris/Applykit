'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Icon } from '@/components/icons';
import { useRoleNavigation } from '@/lib/use-role-navigation';

export function SiteHeader() {
  const pathname = usePathname();
  const { items } = useRoleNavigation();
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => { setMenuOpen(false); }, [pathname]);

  return <header className="site-header">
    <div className="container header-inner">
      <Link href="/" className="brand" aria-label="ApplyKit home"><span className="brand-mark" aria-hidden="true"><Icon name="logo" /></span><span>ApplyKit</span></Link>
      <nav className="main-nav" aria-label="Main navigation">
        {items.map((item) => <Link key={item.href} href={item.href} className={item.className}><Icon name={item.icon} /><span>{item.label}</span></Link>)}
      </nav>
      <button className="mobile-menu-button" type="button" aria-label={menuOpen ? 'Close navigation' : 'Open navigation'} aria-expanded={menuOpen} aria-controls="mobile-navigation" onClick={() => setMenuOpen((open) => !open)}><Icon name={menuOpen ? 'close' : 'menu'} /></button>
    </div>
    {menuOpen ? <nav className="mobile-nav container" id="mobile-navigation" aria-label="Mobile navigation">{items.map((item) => <Link key={item.href} href={item.href} className={item.className}><Icon name={item.icon} /><span>{item.label}</span></Link>)}</nav> : null}
  </header>;
}
