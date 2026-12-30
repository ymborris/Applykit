import JSZip from 'jszip';
import { createProfilePdf } from '@/lib/document-pdf';
import type { CvTemplate } from '@/lib/cv-templates';
import type { Profile } from '@/lib/profile';

/**
 * Package only the two already-paid document outputs. This function must be
 * called from the post-authorization callback; previews never call it.
 */
export async function createApplicationBundle(profile: Profile, template: CvTemplate = 'modern'): Promise<Blob> {
  const zip = new JSZip();
  zip.file('cv.pdf', await createProfilePdf(profile, 'cv', { template }));
  zip.file('cover-letter.pdf', await createProfilePdf(profile, 'cover-letter', { template: 'classic' }));
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
}
