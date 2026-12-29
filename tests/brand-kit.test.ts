import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { brandToCss, createBrandKitZip, defaultBrandProfile, parseBrandProfile } from '@/lib/brand-kit';

describe('Brand Kit', () => {
  it('packages user-supplied details and an optional logo', async () => {
    const profile = { ...defaultBrandProfile, name: 'Example Shop', primaryColor: '#112233' };
    const blob = await createBrandKitZip(profile, { name: 'my logo.png', blob: new Blob(['logo'], { type: 'image/png' }) });
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    expect(await zip.file('brand.css')?.async('string')).toContain('--brand-primary: #112233');
    expect(await zip.file('logo/my_logo.png')?.async('string')).toBe('logo');
    expect(JSON.parse(await zip.file('brand.json')?.async('string') ?? '{}').name).toBe('Example Shop');
  });

  it('validates colors and safely parses saved data', async () => {
    expect(brandToCss({ ...defaultBrandProfile, name: 'Shop' })).toContain(':root');
    expect(parseBrandProfile({ name: 42 }).name).toBe('');
    await expect(createBrandKitZip({ ...defaultBrandProfile, name: 'Shop', primaryColor: 'blue' })).rejects.toThrow('hex');
  });
});
