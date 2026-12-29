import JSZip from 'jszip';
import { createProfilePdf } from '@/lib/document-pdf';
import type { Profile } from '@/lib/profile';

export type BundlePhoto = {
  name: string;
  blob: Blob;
};

function safeName(name: string, index: number) {
  const cleaned = name.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/^\.+/, '');
  return `${String(index + 1).padStart(2, '0')}-${cleaned || 'photo'}`;
}

/** Build an application ZIP entirely in the browser. */
export async function createApplicationBundle(profile: Profile, photos: BundlePhoto[]) {
  const zip = new JSZip();
  zip.file('cv.pdf', await createProfilePdf(profile, 'cv'));
  zip.file('cover-letter.pdf', await createProfilePdf(profile, 'cover-letter'));
  const photoFolder = zip.folder('photos');
  if (photoFolder) {
    photos.forEach((photo, index) => {
      photoFolder.file(safeName(photo.name, index), photo.blob);
    });
  }
  zip.file('README.txt', [
    'ApplyKit application bundle',
    '',
    'CV and cover letter were generated from the saved browser profile.',
    'Only photos explicitly selected by the user are included.',
    'Review all documents and official photo requirements before submission.',
  ].join('\n'));
  return zip.generateAsync({ type: 'blob' });
}
