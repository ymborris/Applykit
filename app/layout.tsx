import type { Metadata } from 'next';
import { SiteHeader } from '@/components/site-header';
import { SiteFooter } from '@/components/site-footer';
import { getSiteSettings, siteBodyFontCss, siteThemeCss } from '@/lib/server/site-settings';
import './globals.css';
import './interface.css';

export const revalidate = 60;

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getSiteSettings();
  return {
    title: { default: 'ApplyKit — CV, Passport Photo & PDF Tools', template: '%s · ApplyKit' },
    description: 'Private, browser-local CV, passport photo, image, and PDF tools.',
    ...(settings.faviconUrl ? { icons: { icon: settings.faviconUrl } } : {}),
  };
}

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const settings = await getSiteSettings();
  const themeCss = [siteThemeCss(settings), siteBodyFontCss(settings)].filter(Boolean).join('\n');
  return <html lang="en"><body>
    {themeCss ? <style dangerouslySetInnerHTML={{ __html: themeCss }} /> : null}
    {settings.customCss ? <style dangerouslySetInnerHTML={{ __html: settings.customCss }} /> : null}
    <SiteHeader logoUrl={settings.logoUrl} />
    <main>{children}</main>
    <SiteFooter />
  </body></html>;
}
