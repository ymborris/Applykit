import type { Metadata } from 'next';
import { SiteHeader } from '@/components/site-header';
import { SiteFooter } from '@/components/site-footer';
import './globals.css';
import './interface.css';

export const metadata: Metadata = {
  title: { default: 'ApplyKit — CV, Passport Photo & PDF Tools', template: '%s · ApplyKit' },
  description: 'Private, browser-local CV, passport photo, image, and PDF tools.',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body><SiteHeader /><main>{children}</main><SiteFooter /></body></html>;
}
