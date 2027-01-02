import type { MetadataRoute } from 'next';
import { launchEnabledPhotoSpecs } from '@/lib/photo-specs';

export const DEFAULT_SITE_URL = 'https://applykit.ymlux.shop';

/** Public, indexable pages. Account, admin, billing, dashboard, and API routes are excluded. */
export const publicRoutes = [
  { path: '/' },
  { path: '/contact' },
  { path: '/legal/terms-of-use' },
  { path: '/legal/usage-policy' },
  { path: '/legal/cookie-policy' },
  { path: '/job-seekers' },
  { path: '/pricing' },
  { path: '/application-bundle' },
  { path: '/application-tracker' },
  { path: '/ats-checker' },
  { path: '/background-remover' },
  { path: '/brand-kit' },
  { path: '/cover-letter-maker' },
  { path: '/cv-maker' },
  { path: '/image-to-pdf' },
  { path: '/image-to-word' },
  { path: '/image/batch' },
  { path: '/image/compressor' },
  { path: '/image/converter' },
  { path: '/image/crop' },
  { path: '/image/resize' },
  { path: '/image/rotate' },
  { path: '/passport-photo-maker' },
  { path: '/pdf/compress' },
  { path: '/pdf/images' },
  { path: '/pdf/merge' },
  { path: '/pdf/ocr' },
  { path: '/pdf/organize' },
  { path: '/pdf/page-numbers' },
  { path: '/pdf/protect' },
  { path: '/pdf/redact' },
  { path: '/pdf/rotate' },
  { path: '/pdf/sign' },
  { path: '/pdf/split' },
  { path: '/pdf/text' },
  { path: '/pdf/watermark' },
  { path: '/pdf/word' },
  { path: '/seller/studio' },
  { path: '/students' },
  { path: '/tools' },
  { path: '/pdf/edit' },
  { path: '/translate' },
  { path: '/translate/text' },
  { path: '/translate/document' },
  { path: '/translate/image' },
  { path: '/word-to-image' },
  { path: '/word-to-pdf' },
] as const;

function normalizeSiteUrl(value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error('The site URL must be a valid http(s) origin.');
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('The site URL must be an http(s) origin without a path, query, or hash.');
  }
  return url.origin;
}

export function getSiteUrl(): string {
  return normalizeSiteUrl(process.env.NEXT_PUBLIC_SITE_URL?.trim() || DEFAULT_SITE_URL);
}

function absoluteUrl(path: string, origin: string): string {
  return new URL(path, `${origin}/`).toString();
}

export function createSitemap(baseUrl = getSiteUrl()): MetadataRoute.Sitemap {
  const origin = normalizeSiteUrl(baseUrl);
  return [
    ...publicRoutes.map((route) => ({ url: absoluteUrl(route.path, origin) })),
    ...launchEnabledPhotoSpecs.filter((spec) => spec.launchEnabled).map((spec) => ({
      url: absoluteUrl(`/passport-photo-maker/${spec.slug}`, origin),
      lastModified: spec.lastVerifiedDate,
    })),
  ];
}

export function createRobots(baseUrl = getSiteUrl()): MetadataRoute.Robots {
  const origin = normalizeSiteUrl(baseUrl);
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: ['/admin', '/account', '/dashboard', '/billing', '/api/'],
    },
    sitemap: `${origin}/sitemap.xml`,
  };
}
