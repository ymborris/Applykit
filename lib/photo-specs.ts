export type LaunchEnabledPhotoSpec = {
  slug: string;
  countryCode: string;
  categoryLabel: string;
  documentChannel: 'digital_upload' | 'paper_print' | 'combined';
  verificationStatus: 'verified';
  launchEnabled: true;
  officialSourceUrl: string;
  lastVerifiedDate: string;
};

/**
 * Public catalog data is intentionally limited to verified, launch-enabled
 * records. Research observations live in docs/BUILD_SPEC.md and must not be
 * exposed as public crop/export presets.
 */
export const launchEnabledPhotoSpecs: LaunchEnabledPhotoSpec[] = [];

export function categoriesForCountry(countryCode: string): LaunchEnabledPhotoSpec[] {
  return launchEnabledPhotoSpecs.filter((spec) => spec.countryCode === countryCode);
}

export const PHOTO_DISCLAIMER =
  'ApplyKit helps with sizing and formatting. It does not guarantee acceptance. The issuing authority makes the final decision. Check the official requirements before submitting.';
