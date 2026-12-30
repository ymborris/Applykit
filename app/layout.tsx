import type { Metadata } from 'next';
import Link from 'next/link';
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
            <nav aria-label="Footer tools">
              <Link href="/job-seekers">Job Seekers Hub</Link>
              <Link href="/pricing">Pricing</Link>
              <Link href="/cv-maker">CV Maker</Link>
              <Link href="/ats-checker">ATS Keyword Checker</Link>
              <Link href="/application-tracker">Application Tracker</Link>
              <Link href="/brand-kit">Brand Kit</Link>
              <Link href="/seller/studio">Seller Studio</Link>
              <Link href="/pdf/organize">Rearrange PDF pages</Link>
              <Link href="/#tool-directory">All Tools</Link>
            </nav>
          </div>
        </footer>
      </body>
    </html>
  );
}
