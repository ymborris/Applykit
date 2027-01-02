import { describe, expect, it } from 'vitest';
import { launchEnabledPhotoSpecs } from '@/lib/photo-specs';
import { createRobots, createSitemap, publicRoutes } from '@/lib/site-metadata';

const origin = 'https://applykit.ymlux.shop';

describe('automatic site metadata', () => {
  it('builds a sitemap with public tools and launch-enabled photo specs', () => {
    const entries = createSitemap(origin);
    const urls = entries.map((entry) => entry.url);
    expect(entries).toHaveLength(publicRoutes.length + launchEnabledPhotoSpecs.length);
    expect(new Set(urls).size).toBe(urls.length);
    expect(urls).toContain(`${origin}/`);
    expect(urls).toContain(`${origin}/job-seekers`);
    expect(urls).toContain(`${origin}/pricing`);
    expect(urls).toContain(`${origin}/cv-maker`);
    expect(urls).toContain(`${origin}/pdf/organize`);

    for (const spec of launchEnabledPhotoSpecs) {
      expect(entries).toContainEqual({
        url: `${origin}/passport-photo-maker/${spec.slug}`,
        lastModified: spec.lastVerifiedDate,
      });
    }

    for (const privatePath of ['/admin', '/account', '/dashboard', '/billing', '/api']) {
      expect(urls.some((url) => new URL(url).pathname.startsWith(privatePath))).toBe(false);
    }
  });

  it('points robots at the sitemap and excludes private routes', () => {
    const robots = createRobots('https://example.com/');
    expect(robots).toMatchObject({
      sitemap: 'https://example.com/sitemap.xml',
      rules: {
        userAgent: '*',
        allow: '/',
        disallow: expect.arrayContaining(['/admin', '/account', '/dashboard', '/billing', '/api/']),
      },
    });
  });

  it('rejects invalid site origins instead of generating broken URLs', () => {
    expect(() => createSitemap('not a url')).toThrow('valid http(s) origin');
    expect(() => createRobots('https://example.com/a-path')).toThrow('without a path');
  });
});
