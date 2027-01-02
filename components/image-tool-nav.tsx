import Link from 'next/link';

const items = [
  { href: '/image/converter', label: 'Converter' },
  { href: '/image/resize', label: 'Resize' },
  { href: '/image/compressor', label: 'Compressor' },
  { href: '/image/crop', label: 'Crop' },
  { href: '/image/rotate', label: 'Rotate' },
  { href: '/image/batch', label: 'Batch' },
  { href: '/image-to-pdf', label: 'Image → PDF' },
  { href: '/image-to-word', label: 'Image → Word' },
];

export function ImageToolNav({ active }: { active: string }) {
  return <nav className="tool-tabs" aria-label="Image tools">{items.map((item) => <Link className={item.href === active ? 'active' : ''} href={item.href} key={item.href}>{item.label}</Link>)}</nav>;
}
