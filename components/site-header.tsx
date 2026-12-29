import Link from 'next/link';
import { Icon } from '@/components/icons';

const links: Array<{ href: string; label: string; className?: string }> = [
  { href: '/', label: 'Home' },
  { href: '/passport-photo-maker', label: 'Passport Photo' },
  { href: '/image-to-pdf', label: 'PDF Tools', className: 'nav-pdf-tools' },
  { href: '/image/converter', label: 'Image Tools', className: 'nav-image-tools' },
  { href: '/cv-maker', label: 'CV & Letters', className: 'nav-cv-letters' },
  { href: '/brand-kit', label: 'Brand Kit' },
  { href: '/seller/studio', label: 'Seller Studio' },
  { href: '/application-tracker', label: 'Application Tracker' },
  { href: '/ats-checker', label: 'ATS Keyword Tracker' },
  { href: '/#tool-directory', label: 'All Tools' },
  { href: '/billing', label: 'Billing' },
];

export function SiteHeader() {
  return (
    <header className="site-header">
      <div className="container header-inner">
        <Link href="/" className="brand" aria-label="ApplyKit home">
          <span className="brand-mark" aria-hidden="true"><Icon name="logo" /></span>
          <span>ApplyKit</span>
        </Link>
        <nav className="main-nav" aria-label="Main navigation">
          {links.map((link) => (
            <Link key={link.href} href={link.href} className={link.className}>{link.label}</Link>
          ))}
          <Link href="/account">Account</Link>
        </nav>
      </div>
    </header>
  );
}
