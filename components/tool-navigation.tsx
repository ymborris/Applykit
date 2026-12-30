'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Icon } from '@/components/icons';
import { useRoleNavigation } from '@/lib/use-role-navigation';
import { freeToolGroupForPath } from '@/src/lib/free-tools';

const GROUP_HUBS: Record<string, { href: string; label: string }> = {
  'pdf-tools': { href: '/image-to-pdf', label: 'PDF Tools' },
  'image-tools': { href: '/image/converter', label: 'Image Tools' },
  'job-hunt': { href: '/job-seekers', label: 'Job Seekers Hub' },
  students: { href: '/students', label: 'Students Hub' },
  seller: { href: '/seller/studio', label: 'Seller Studio' },
  'translate-text': { href: '/translate', label: 'Translate & Text' },
};

export function parentHubForPath(pathname: string): { href: string; label: string } | null {
  const path = pathname.split(/[?#]/, 1)[0].replace(/\/$/, '') || '/';
  if (path === '/' || path === '/tools') return null;
  if (path === '/admin/hosting') return { href: '/admin', label: 'Admin' };
  if (path === '/admin') return null;
  if (path === '/billing' || path === '/dashboard') return { href: '/account', label: 'Account' };
  if (path === '/account') return null;
  if (path === '/pricing') return { href: '/', label: 'Home' };
  if (path.startsWith('/passport-photo-maker/')) return { href: '/passport-photo-maker', label: 'Passport Photo' };
  const group = freeToolGroupForPath(path);
  if (group) {
    const hub = GROUP_HUBS[group.id];
    if (hub && path !== hub.href) return hub;
    return { href: '/tools', label: 'All Tools' };
  }
  if (path.startsWith('/passport-photo-maker')) return { href: '/passport-photo-maker', label: 'Passport Photo' };
  return { href: '/tools', label: 'All Tools' };
}

export function ToolBreadcrumb({ title }: { title: string }) {
  const pathname = usePathname();
  const router = useRouter();
  const parent = parentHubForPath(pathname);
  if (!parent) return null;
  const destination = parent;

  function goBack() {
    if (typeof window !== 'undefined' && window.history.length > 1) router.back();
    else router.push(destination.href);
  }

  return <nav className="tool-breadcrumb" aria-label="Breadcrumb">
    <button type="button" className="back-button" onClick={goBack}><Icon name="back" />Back</button>
    <div className="breadcrumb-trail"><Link href={destination.href}><Icon name="home" />{destination.label}</Link><span aria-hidden="true">/</span><span aria-current="page">{title}</span></div>
  </nav>;
}

export function ToolNavigation() {
  const pathname = usePathname();
  const { items } = useRoleNavigation();
  return <aside className="tool-sidebar" aria-label="Account navigation">
    <div className="tool-sidebar-label">APPLYKIT</div>
    <nav>{items.map((item) => <Link key={item.href} href={item.href} className={pathname === item.href ? 'active' : ''}><Icon name={item.icon} /><span>{item.label}</span></Link>)}</nav>
  </aside>;
}
