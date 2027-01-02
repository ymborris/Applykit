import type { IconName } from '@/components/icons';

export type NavigationItem = {
  href: string;
  label: string;
  icon: IconName;
  className?: string;
  /** Shown in the desktop header bar; everything else lives in the Options panel. */
  primary?: boolean;
};

/** Pricing is deliberately penultimate and Account is last in every surface. */
export const NAVIGATION_ITEMS: readonly NavigationItem[] = [
  { href: '/', label: 'Home', icon: 'home', primary: true },
  { href: '/job-seekers', label: 'Job Seekers', icon: 'cv', className: 'nav-job-seekers', primary: true },
  { href: '/seller/studio', label: 'Seller Tools', icon: 'seller', className: 'nav-secondary-tool', primary: true },
  { href: '/students', label: 'Students', icon: 'account', className: 'nav-secondary-tool', primary: true },
  { href: '/passport-photo-maker', label: 'Passport Photo', icon: 'passport', primary: true },
  { href: '/image-to-pdf', label: 'PDF Tools', icon: 'pdf', className: 'nav-pdf-tools', primary: true },
  { href: '/tools', label: 'All Tools', icon: 'grid', className: 'nav-secondary-tool', primary: true },
  { href: '/image/converter', label: 'Image Tools', icon: 'image', className: 'nav-image-tools' },
  { href: '/translate', label: 'Translate', icon: 'translate', className: 'nav-secondary-tool' },
  { href: '/pricing', label: 'Pricing', icon: 'credits' },
  { href: '/account', label: 'Account', icon: 'account' },
] as const;

export const ADMIN_NAVIGATION_ITEM: NavigationItem = {
  href: '/admin', label: 'Admin', icon: 'shield', className: 'nav-admin',
};

export function navigationForRole(isAdmin: boolean): readonly NavigationItem[] {
  if (!isAdmin) return NAVIGATION_ITEMS;
  const pricingIndex = NAVIGATION_ITEMS.findIndex((item) => item.href === '/pricing');
  return [
    ...NAVIGATION_ITEMS.slice(0, pricingIndex),
    ADMIN_NAVIGATION_ITEM,
    ...NAVIGATION_ITEMS.slice(pricingIndex),
  ];
}
