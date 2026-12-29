import { describe, expect, it } from 'vitest';
import { createListingPack, validateListingOptions } from '@/lib/seller-studio';

const options = {
  width: 1000,
  height: 1000,
  format: 'image/jpeg' as const,
  quality: 85,
  fit: 'contain' as const,
  backgroundColor: '#ffffff',
};

describe('Seller Studio listing packs', () => {
  it('validates exact dimensions, quality, and background colors', () => {
    expect(() => validateListingOptions(options)).not.toThrow();
    expect(() => validateListingOptions({ ...options, width: 0 })).toThrow('positive');
    expect(() => validateListingOptions({ ...options, quality: 10 })).toThrow('quality');
    expect(() => validateListingOptions({ ...options, backgroundColor: 'white' })).toThrow('hex');
  });

  it('does not pretend browser image processing runs on a server', async () => {
    const file = new File(['image'], 'product.png', { type: 'image/png' });
    await expect(createListingPack([file], options)).rejects.toThrow('browser');
  });
});
