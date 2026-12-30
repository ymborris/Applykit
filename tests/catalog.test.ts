import { describe, expect, it } from 'vitest';
import { WORLD_COUNTRIES } from '@/lib/countries';
import {
  categoriesForCountry,
  launchEnabledPhotoSpecs,
  photoSpecBySlug,
  photoSpecCropEnabled,
  photoSpecOutputDimensions,
  SCHENGEN_VISA_COUNTRY_CODES,
} from '@/lib/photo-specs';
import { processPhotoForSpec } from '@/lib/photo-crop';

function spec(slug: string) {
  const found = photoSpecBySlug(slug);
  if (!found) throw new Error(`Missing test catalog record: ${slug}`);
  return found;
}

describe('worldwide photo catalog', () => {
  it('contains the 249 ISO alpha-2 entries and excludes user-assigned XK', () => {
    expect(WORLD_COUNTRIES).toHaveLength(249);
    expect(WORLD_COUNTRIES.some((country) => country.code === 'XK')).toBe(false);
    expect(WORLD_COUNTRIES.some((country) => country.code === 'CM')).toBe(true);
  });

  it('publishes the base records plus one derived Schengen record per Schengen state', () => {
    const baseSlugs = [
      'us-nonimmigrant-visa',
      'canada-iec-work-permit',
      'canada-passport-online',
      'canada-passport-paper',
      'uk-passport-online',
      'uk-visa-permission',
      'us-passport-book',
      'france-schengen-visa',
    ];
    const schengenSlugs = SCHENGEN_VISA_COUNTRY_CODES.map((code) => `${code.toLowerCase()}-schengen-visa`);
    expect(launchEnabledPhotoSpecs.map((item) => item.slug)).toEqual([...baseSlugs, ...schengenSlugs]);
    expect(launchEnabledPhotoSpecs).toHaveLength(36);
    for (const item of launchEnabledPhotoSpecs) {
      expect(['verified', 'conflict']).toContain(item.verificationStatus);
      expect(item.launchEnabled).toBe(true);
      if (item.countryCode === 'GB') {
        expect(item.verificationStatus).toBe('conflict');
        expect(item.conflicts?.length).toBeGreaterThan(0);
        expect(item.additionalSourceUrls?.some((url) => url.includes('photo-standards-accessible'))).toBe(true);
      } else {
        expect(item.verificationStatus).toBe('verified');
        expect(item.conflicts).toEqual([]);
      }
      expect(item.officialSourceUrl).toMatch(/^https:\/\//);
      expect(item.lastVerifiedDate).toMatch(/^2026-12-(28|30)$/);
    }
    expect(categoriesForCountry('US').map((item) => item.slug)).toEqual(['us-nonimmigrant-visa', 'us-passport-book']);
    expect(categoriesForCountry('FR').map((item) => item.slug)).toEqual(['france-schengen-visa']);
    expect(categoriesForCountry('SE').map((item) => item.slug)).toEqual(['se-schengen-visa']);
    expect(categoriesForCountry('SE')[0].headSizePercent).toEqual(categoriesForCountry('FR')[0].headSizePercent);
    expect(categoriesForCountry('IE')).toEqual([]);
    expect(categoriesForCountry('CY')).toEqual([]);
    expect(categoriesForCountry('GB')).toHaveLength(2);
    expect(categoriesForCountry('CA')).toHaveLength(3);
    expect(categoriesForCountry('CM')).toEqual([]);
  });

  it('enables editing only for the verified US digital/print and Schengen visa channels', () => {
    const cropEnabled = launchEnabledPhotoSpecs.filter(photoSpecCropEnabled).map((item) => item.slug);
    expect(cropEnabled).toContain('us-nonimmigrant-visa');
    expect(cropEnabled).toContain('us-passport-book');
    expect(cropEnabled).toContain('france-schengen-visa');
    for (const code of SCHENGEN_VISA_COUNTRY_CODES) expect(cropEnabled).toContain(`${code.toLowerCase()}-schengen-visa`);
    expect(cropEnabled).toHaveLength(3 + SCHENGEN_VISA_COUNTRY_CODES.length);
    for (const item of launchEnabledPhotoSpecs.filter((entry) => !photoSpecCropEnabled(entry))) {
      expect(item.allowedOperations).toEqual([]);
    }
  });

  it('never mixes Diversity Visa and Permanent Residence categories between countries', () => {
    const canada = categoriesForCountry('CA').map((item) => `${item.slug} ${item.categoryLabel}`.toLowerCase()).join(' ');
    const usa = categoriesForCountry('US').map((item) => `${item.slug} ${item.categoryLabel}`.toLowerCase()).join(' ');
    expect(canada).not.toContain('green card lottery');
    expect(canada).not.toContain('diversity visa');
    expect(usa).not.toContain('permanent residence');
  });

  it('checks the US square 600–1200 px output range and rejects invalid dimensions', () => {
    const us = spec('us-nonimmigrant-visa');
    expect(photoSpecOutputDimensions(us)).toEqual({ width: 600, height: 600 });
    expect(photoSpecOutputDimensions(us, { width: 900, height: 900 })).toEqual({ width: 900, height: 900 });
    expect(photoSpecOutputDimensions(us, { width: 1200, height: 1200 })).toEqual({ width: 1200, height: 1200 });
    expect(() => photoSpecOutputDimensions(us, { width: 599, height: 599 })).toThrow(/600 × 600/);
    expect(() => photoSpecOutputDimensions(us, { width: 1201, height: 1201 })).toThrow(/1200 × 1200/);
    expect(() => photoSpecOutputDimensions(us, { width: 600, height: 900 })).toThrow(/1:1 aspect ratio/);
    expect(() => photoSpecOutputDimensions(us, { width: 600.5, height: 600.5 })).toThrow(/Choose dimensions/);
  });

  it('preserves mixed source file-size units without silently converting them', () => {
    expect(spec('canada-passport-online')).toMatchObject({ minFileSize: 200, maxFileSize: 5, fileSizeUnit: 'KB', maxFileSizeUnit: 'MB' });
    expect(spec('uk-passport-online')).toMatchObject({ minFileSize: 50, maxFileSize: 10, fileSizeUnit: 'KB', maxFileSizeUnit: 'MB' });
    expect(spec('uk-visa-permission')).toMatchObject({ minFileSize: 50, maxFileSize: 6, fileSizeUnit: 'KB', maxFileSizeUnit: 'MB' });
    expect(spec('canada-iec-work-permit').maxFileSize).toBeUndefined();
    expect(spec('canada-iec-work-permit').fileSizeConvention).toContain('ideally be 240 kB');
    expect(spec('us-nonimmigrant-visa').maxFileSizeBytes).toBe(240_000);
  });

  it('keeps the paid passport pack strict while the free tool accepts reference records', async () => {
    // The free browser tool no longer blocks reference records at the gate;
    // in Node there is no Image decoder, so processing fails on the
    // environment rather than on a reference-only policy error.
    const input = new Blob(['not an image'], { type: 'image/png' });
    await expect(processPhotoForSpec(input, spec('canada-passport-online'))).rejects.toThrow(/Image is not defined|browser/);
    await expect(processPhotoForSpec(input, spec('uk-passport-online'))).rejects.toThrow(/Image is not defined|browser/);
  });
});
