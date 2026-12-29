import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { createApplicationBundle } from '@/lib/application-bundle';
import { emptyProfile } from '@/lib/profile';

describe('application bundle', () => {
  it('packages both PDFs, only selected photos, and review notes', async () => {
    const blob = await createApplicationBundle(
      { ...emptyProfile, fullName: 'Test Applicant', skills: 'TypeScript' },
      [{ name: 'my photo.png', blob: new Blob(['test-image'], { type: 'image/png' }) }],
    );
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    expect(Object.keys(zip.files)).toEqual(expect.arrayContaining([
      'cv.pdf',
      'cover-letter.pdf',
      'photos/01-my_photo.png',
      'README.txt',
    ]));
    expect(await zip.file('photos/01-my_photo.png')?.async('string')).toBe('test-image');
  });
});
