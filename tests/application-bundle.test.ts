import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { createApplicationBundle } from '@/lib/application-bundle';
import { emptyProfile } from '@/lib/profile';

describe('application bundle', () => {
  it('packages exactly the CV and cover-letter PDFs after authorization', async () => {
    const blob = await createApplicationBundle(
      { ...emptyProfile, fullName: 'Test Applicant', skills: 'TypeScript' },
      'european-cv',
    );
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    expect(Object.keys(zip.files).sort()).toEqual(['cover-letter.pdf', 'cv.pdf']);
    expect(zip.file('photos/01-my_photo.png')).toBeNull();
    expect(zip.file('README.txt')).toBeNull();
    for (const name of ['cv.pdf', 'cover-letter.pdf']) {
      const bytes = await zip.file(name)!.async('uint8array');
      expect(new TextDecoder().decode(bytes.slice(0, 4))).toBe('%PDF');
    }
  });
});
