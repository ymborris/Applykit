import { describe, expect, it } from 'vitest';
import { WORLD_COUNTRIES } from '@/lib/countries';
import { categoriesForCountry, launchEnabledPhotoSpecs } from '@/lib/photo-specs';

describe('worldwide photo catalog', () => {
  it('contains the 249 ISO alpha-2 entries and excludes user-assigned XK', () => {
    expect(WORLD_COUNTRIES).toHaveLength(249);
    expect(WORLD_COUNTRIES.some((country) => country.code === 'XK')).toBe(false);
    expect(WORLD_COUNTRIES.some((country) => country.code === 'CM')).toBe(true);
  });

  it('does not expose unverified records as launch-enabled categories', () => {
    expect(launchEnabledPhotoSpecs).toEqual([]);
    expect(categoriesForCountry('US')).toEqual([]);
    expect(categoriesForCountry('CM')).toEqual([]);
  });
});
