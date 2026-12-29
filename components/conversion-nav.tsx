import Link from 'next/link';

const conversions = [
  { href: '/image-to-pdf', label: 'Image → PDF' },
  { href: '/pdf/images', label: 'PDF → Image' },
  { href: '/word-to-pdf', label: 'Word → PDF' },
  { href: '/pdf/word', label: 'PDF → Word' },
  { href: '/image-to-word', label: 'Image → Word' },
  { href: '/word-to-image', label: 'Word → Image' },
];

export function ConversionNav({ active }: { active?: string }) {
  return (
    <nav className="tool-tabs conversion-tabs" aria-label="Document conversion tools">
      {conversions.map((item) => <Link key={item.href} className={active === item.href ? 'active' : ''} aria-current={active === item.href ? 'page' : undefined} href={item.href}>{item.label}</Link>)}
    </nav>
  );
}
