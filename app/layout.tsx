import type { Metadata } from 'next';
import { SiteHeader } from '@/components/site-header';
import './globals.css';
import './interface.css';

export const metadata: Metadata = {
  title: {
    default: 'ApplyKit — CV, Passport Photo & PDF Tools',
    template: '%s · ApplyKit',
  },
  description: 'Private, browser-local CV, passport photo, image, and PDF tools.',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <SiteHeader />
        <main>{children}</main>
        <footer className="site-footer">
          <div className="container footer-grid">
            <div>
              <strong>ApplyKit</strong>
              <p>CV Maker, Passport Photo Maker &amp; PDF Tools</p>
            </div>
            <p>Files are processed in your browser whenever a tool is available. No government acceptance is guaranteed.</p>
          </div>
        </footer>
      </body>
    </html>
  );
}
