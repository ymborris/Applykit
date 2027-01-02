import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { brandToCss, createBrandKitZip, createExpandedBrandKitZip, defaultBrandProfile, parseBrandProfile } from '@/lib/brand-kit';

describe('Brand Kit', () => {
  it('packages user-supplied details and an optional logo', async () => {
    const profile = { ...defaultBrandProfile, name: 'Example Shop', primaryColor: '#112233' };
    const blob = await createBrandKitZip(profile, { name: 'my logo.png', blob: new Blob(['logo'], { type: 'image/png' }) });
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    expect(await zip.file('brand.css')?.async('string')).toContain('--brand-primary: #112233');
    expect(await zip.file('logo/my_logo.png')?.async('string')).toBe('logo');
    expect(JSON.parse(await zip.file('brand.json')?.async('string') ?? '{}').name).toBe('Example Shop');
    for (const name of ['logo/brand-mark.svg', 'favicon.ico', 'favicon.png', 'favicon.svg', 'favicon/favicon.ico', 'favicon/favicon.png', 'favicon/favicon.svg', 'colors.json']) {
      expect(zip.file(name), name).not.toBeNull();
    }
    const png = await zip.file('favicon/favicon.png')!.async('uint8array');
    expect(Array.from(png.slice(0, 8))).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    const ico = await zip.file('favicon.ico')!.async('uint8array');
    expect(ico[2]).toBe(1);
    expect(Array.from(ico.slice(22, 30))).toEqual(Array.from(png.slice(0, 8)));
    expect(await zip.file('colors.json')?.async('string')).toContain('#112233');
    expect(await zip.file('logo/brand-mark.svg')?.async('string')).toContain('Example Shop');
  });

  it('creates a usable favicon and editable mark without an uploaded logo', async () => {
    const blob = await createBrandKitZip({ ...defaultBrandProfile, name: 'Local Brand' });
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    expect(await zip.file('logo/brand-mark.svg')?.async('string')).toContain('Local Brand');
    expect(zip.file('favicon/favicon.png')).not.toBeNull();
    expect(zip.file('favicon/favicon.ico')).not.toBeNull();
    expect(JSON.parse(await zip.file('brand.json')?.async('string') ?? '{}').assets.logo).toBe('logo/brand-mark.svg');
  });

  it('packages the expanded free kit: banners, avatars, watermark, email, palette exports', async () => {
    const profile = { ...defaultBrandProfile, name: 'Banner Brand', website: 'https://example.com', email: 'hi@example.com' };
    const blob = await createBrandKitZip(profile);
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    for (const name of [
      'banners/youtube-banner.svg', 'banners/x-banner.svg', 'banners/facebook-banner.svg',
      'banners/linkedin-banner.svg', 'banners/etsy-banner.svg', 'banners/shopify-banner.svg',
      'banners/youtube-safe-area-guide.svg', 'banners/BANNERS.txt',
      'profile/profile.svg', 'profile/profile-400.png', 'profile/profile-800.png',
      'app-icon/app-icon.svg', 'app-icon/app-icon-512.png',
      'favicon/apple-touch-icon.png', 'favicon/icon-192.png', 'favicon/icon-512.png',
      'watermark/watermark.svg', 'watermark/watermark-tile.png',
      'email/email-header.svg', 'email/email-signature.html',
      'colors.css', 'colors.hex.txt', 'colors.rgb.txt',
    ]) {
      expect(zip.file(name), name).not.toBeNull();
    }
    const youtube = await zip.file('banners/youtube-banner.svg')!.async('string');
    expect(youtube).toContain('width="2560"');
    expect(youtube).toContain('height="1440"');
    expect(youtube).toContain('Banner Brand');
    expect(await zip.file('colors.hex.txt')!.async('string')).toContain(defaultBrandProfile.primaryColor);
    expect(await zip.file('email/email-signature.html')!.async('string')).toContain('hi@example.com');
  });

  it('expanded pack adds template variants, business card, and invoice header', async () => {
    const profile = { ...defaultBrandProfile, name: 'Pro Seller' };
    const blob = await createExpandedBrandKitZip(profile);
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    for (const name of [
      'templates/banner-photo-template.svg', 'templates/banner-text-template.svg',
      'templates/brand-social-photo-template.svg', 'templates/brand-social-text-template.svg',
      'business-card/business-card.svg', 'business-card/business-card.pdf',
      'invoice/invoice-header.svg', 'invoice/invoice-header.pdf',
      'guidelines/brand-guidelines.pdf',
    ]) {
      expect(zip.file(name), name).not.toBeNull();
    }
    expect(await zip.file('business-card/business-card.svg')!.async('string')).toContain('Pro Seller');
    expect(await zip.file('invoice/invoice-header.pdf')!.async('uint8array')).satisfies((bytes: Uint8Array) => Array.from(bytes.slice(0, 5)).join(',') === '37,80,68,70,45');
  });

  it('validates colors and safely parses saved data', async () => {
    expect(brandToCss({ ...defaultBrandProfile, name: 'Shop' })).toContain(':root');
    expect(parseBrandProfile({ name: 42 }).name).toBe('');
    await expect(createBrandKitZip({ ...defaultBrandProfile, name: 'Shop', primaryColor: 'blue' })).rejects.toThrow('hex');
  });
});
