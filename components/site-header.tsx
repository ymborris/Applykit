import Link from 'next/link';

const links = [
  { href: '/passport-photo-maker', label: 'Passport Photo' },
  { href: '/image-to-pdf', label: 'PDF Tools' },
  { href: '/image/converter', label: 'Image Tools' },
  { href: '/cv-maker', label: 'CV & Letters' },
  { href: '/#tool-directory', label: 'All Tools' },
  { href: '/billing', label: 'Billing' },
];

export function SiteHeader() {
  return (
    <header className="site-header">
      <div className="container header-inner">
        <Link href="/" className="brand" aria-label="ApplyKit home">
          <span className="brand-mark" aria-hidden="true">AK</span>
          <span>ApplyKit</span>
        </Link>
        <nav className="main-nav" aria-label="Main navigation">
          {links.map((link) => (
            <Link key={link.href} href={link.href}>{link.label}</Link>
          ))}
          <Link href="/account">Account</Link>
        </nav>
      </div>
    </header>
  );
}
