import { countryName } from '@/lib/countries';
export type PhotoOperation = 'crop' | 'resize' | 'rotate' | 'backgroundReplacement' | 'retouch';

export type PhotoRangeRule = {
  min: number;
  max: number;
  definition: string;
};

/**
 * Public catalog records. A launch-enabled record can be a reference page or an
 * editable preset; allowedOperations determines which one it is. Draft research
 * remains in docs/BUILD_SPEC.md. A conflicted record may be public only as a
 * reference page with its conflict shown; editing requires verified status and
 * an empty conflicts list.
 *
 * Pixel limits are source values. fileSizeConvention records any byte
 * conversion instead of silently changing the source's unit wording.
 */
export type LaunchEnabledPhotoSpec = {
  slug: string;
  countryCode: string;
  categoryLabel: string;
  documentChannel: 'digital_upload' | 'paper_print' | 'combined';
  verificationStatus: 'verified' | 'conflict';
  launchEnabled: true;
  officialSourceUrl: string;
  additionalSourceUrls?: string[];
  sourceTitle?: string;
  sourceModifiedDate?: string;
  sourcePublishedDate?: string;
  lastVerifiedDate: string;
  printWidthMm?: number;
  printHeightMm?: number;
  printWidthMmMinimum?: boolean;
  printHeightMmMinimum?: boolean;
  printWidthIn?: number;
  printHeightIn?: number;
  printPaperRules?: string;
  digitalMinWidthPx?: number;
  digitalMinHeightPx?: number;
  digitalMaxWidthPx?: number;
  digitalMaxHeightPx?: number;
  digitalExactWidthPx?: number;
  digitalExactHeightPx?: number;
  aspectRatio?: string;
  orientation?: 'portrait' | 'landscape' | 'square';
  allowedFormats?: string[];
  maxFileSize?: number;
  minFileSize?: number;
  fileSizeUnit?: 'kB' | 'KB' | 'MB' | 'bytes';
  maxFileSizeUnit?: 'kB' | 'KB' | 'MB' | 'bytes';
  maxFileSizeBytes?: number;
  minFileSizeBytes?: number;
  maxCompressionRatio?: number;
  fileSizeConvention?: string;
  scanDpi?: number;
  scanDpiMinimum?: boolean;
  digitalColour?: string;
  headSizePercent?: PhotoRangeRule;
  headSizeMillimetres?: PhotoRangeRule;
  eyeLinePercentFromBottom?: PhotoRangeRule;
  backgroundColour?: string;
  copiesRequired?: string;
  recencyLimit?: string;
  glassesRules?: string;
  headCoveringRules?: string;
  professionalPhotographerRequired?: boolean | 'unknown';
  originalUnalteredRequired?: boolean | 'unknown';
  diyPhotoPermitted?: boolean | 'unknown';
  backgroundReplacementPermitted?: boolean | 'unknown';
  allowedOperations: PhotoOperation[];
  channelNote?: string;
  sourceNotes?: string;
  /** Unresolved conflicts that block editing; reference publication must show them. */
  conflicts?: string[];
  /** Source conflicts explicitly excluded from this channel's scoped requirements. */
  excludedConflicts?: string[];
};

const US_DIGITAL_SOURCE = 'https://travel.state.gov/content/travel/en/us-visas/visa-information-resources/photos/digital-image-requirements.html';
const US_PHOTO_SOURCE = 'https://travel.state.gov/content/travel/en/us-visas/visa-information-resources/photos.html';
const US_COMPOSITION_SOURCE = 'https://travel.state.gov/content/travel/en/us-visas/visa-information-resources/photos/photo-composition-template.html';
const CA_IEC_SOURCE = 'https://www.canada.ca/en/immigration-refugees-citizenship/services/work-canada/iec/apply-work-permit.html';
const CA_PASSPORT_SOURCE = 'https://www.canada.ca/en/immigration-refugees-citizenship/services/canadian-passports/photos.html';
const UK_PASSPORT_SOURCE = 'https://www.gov.uk/photos-for-passports';
const UK_VISA_SOURCE = 'https://www.gov.uk/guidance/how-to-take-a-photo-for-a-visa-application-or-permission';

const basePhotoSpecs: LaunchEnabledPhotoSpec[] = [
  {
    slug: 'us-nonimmigrant-visa',
    countryCode: 'US',
    categoryLabel: 'U.S. nonimmigrant visa — DS-160/DS-1648 digital upload',
    documentChannel: 'digital_upload',
    verificationStatus: 'verified',
    launchEnabled: true,
    officialSourceUrl: US_DIGITAL_SOURCE,
    additionalSourceUrls: [US_PHOTO_SOURCE, US_COMPOSITION_SOURCE],
    sourceTitle: 'U.S. Department of State — Digital Image Requirements and Photo Composition Template',
    lastVerifiedDate: '2026-12-28',
    printWidthMm: 51,
    printHeightMm: 51,
    printWidthIn: 2,
    printHeightIn: 2,
    digitalMinWidthPx: 600,
    digitalMinHeightPx: 600,
    digitalMaxWidthPx: 1200,
    digitalMaxHeightPx: 1200,
    aspectRatio: '1:1',
    orientation: 'square',
    allowedFormats: ['JPEG'],
    maxFileSize: 240,
    fileSizeUnit: 'kB',
    maxFileSizeBytes: 240_000,
    maxCompressionRatio: 20,
    fileSizeConvention: 'The source says “kB”. ApplyKit uses the conservative decimal convention 1 kB = 1,000 bytes for its 240,000-byte export ceiling; confirm the upload portal before submitting. The separate compression-ratio limit cannot be verified from pixel dimensions and file size alone.',
    scanDpi: 300,
    digitalColour: '24-bit colour in sRGB',
    headSizePercent: {
      min: 50,
      max: 69,
      definition: 'Top of hair to bottom of chin, as a percentage of the digital image height.',
    },
    eyeLinePercentFromBottom: {
      min: 56,
      max: 69,
      definition: 'Eye level measured upward from the bottom of the digital image.',
    },
    backgroundColour: 'Plain white or off-white',
    copiesRequired: 'One digital upload for DS-160/DS-1648; check the embassy or consulate for any additional printed photo.',
    recencyLimit: 'Taken within the last 6 months and reflecting current appearance.',
    glassesRules: 'Eyeglasses are generally not allowed in new visa photos except for narrowly documented medical circumstances.',
    headCoveringRules: 'Religious or medical exceptions are described by the official guidance; the full face must remain visible.',
    professionalPhotographerRequired: false,
    originalUnalteredRequired: 'unknown',
    diyPhotoPermitted: true,
    backgroundReplacementPermitted: 'unknown',
    allowedOperations: ['crop', 'resize'],
    channelNote: 'Only the DS-160/DS-1648 digital-upload route is enabled. The official digital range is 600–1200 px square; ApplyKit defaults to 600 × 600 px, the output of the State Department’s own crop tool. Do not use this preset for online passport renewal, DS-260, or the annual Diversity Visa cycle.',
    sourceNotes: 'Crop and resize are enabled because the official page describes those operations in the State Department tool. Appearance-changing enhancement or alteration remains prohibited. Background replacement and retouching are not enabled. Printed head-size wording differs between official pages, so ApplyKit uses only the consistent digital percentage rule and does not display a printed head-size gauge.',
    conflicts: [],
    excludedConflicts: ['The general photo page and composition template use different printed millimetre ranges. That printed field is excluded from this digital preset; the digital percentage rules are consistent.'],
  },
  {
    slug: 'canada-iec-work-permit',
    countryCode: 'CA',
    categoryLabel: 'Canada IEC — work permit digital photo',
    documentChannel: 'digital_upload',
    verificationStatus: 'verified',
    launchEnabled: true,
    officialSourceUrl: CA_IEC_SOURCE,
    sourceTitle: 'Immigration, Refugees and Citizenship Canada — International Experience Canada: Submit your work permit application',
    sourceModifiedDate: '2026-12-22',
    lastVerifiedDate: '2026-12-28',
    printWidthMm: 35,
    printHeightMm: 45,
    printWidthMmMinimum: true,
    printHeightMmMinimum: true,
    digitalMinWidthPx: 420,
    digitalMinHeightPx: 540,
    scanDpi: 600,
    scanDpiMinimum: true,
    allowedFormats: ['JPEG', 'JPEG2000'],
    minFileSize: 60,
    fileSizeUnit: 'kB',
    fileSizeConvention: 'Reference only: the source says the final size should ideally be 240 kB but not less than 60 kB. The 240 kB value is a recommendation, not a hard maximum. No byte conversion or export is enabled.',
    digitalColour: '24-bit colour in RGB colour space',
    headSizeMillimetres: { min: 31, max: 36, definition: 'Chin to crown.' },
    professionalPhotographerRequired: 'unknown',
    originalUnalteredRequired: 'unknown',
    diyPhotoPermitted: 'unknown',
    backgroundReplacementPermitted: 'unknown',
    allowedOperations: [],
    channelNote: 'Reference only: the IEC page specifies a final frame but does not expressly authorize third-party cropping or resizing. Follow the instructions in your IRCC secure account.',
    sourceNotes: 'This record is specific to IEC work permits. Do not apply Canadian passport, permanent-residence, or visitor-visa rules to it.',
    conflicts: [],
  },
  {
    slug: 'canada-passport-online',
    countryCode: 'CA',
    categoryLabel: 'Canadian passport — online renewal digital photo',
    documentChannel: 'digital_upload',
    verificationStatus: 'verified',
    launchEnabled: true,
    officialSourceUrl: CA_PASSPORT_SOURCE,
    sourceTitle: 'Immigration, Refugees and Citizenship Canada — Passport photo requirements',
    sourceModifiedDate: '2026-11-25',
    lastVerifiedDate: '2026-12-28',
    digitalMinWidthPx: 1200,
    digitalMinHeightPx: 1800,
    digitalMaxWidthPx: 3000,
    digitalMaxHeightPx: 4500,
    aspectRatio: '3:2',
    orientation: 'portrait',
    allowedFormats: ['JPG', 'JPEG'],
    minFileSize: 200,
    maxFileSize: 5,
    fileSizeUnit: 'KB',
    maxFileSizeUnit: 'MB',
    fileSizeConvention: 'Reference only: source values are 200 KB to 5 MB; no byte conversion or export is enabled.',
    headSizePercent: { min: 45, max: 50, definition: 'Chin to crown (top of head), as a percentage of photo height.' },
    backgroundColour: 'Plain white or light-coloured',
    copiesRequired: 'Ask the photographer for both digital and printed copies so either renewal route remains available; online renewal also requires photographer details.',
    recencyLimit: 'Taken no more than 6 months before the application.',
    professionalPhotographerRequired: true,
    originalUnalteredRequired: true,
    diyPhotoPermitted: false,
    backgroundReplacementPermitted: false,
    allowedOperations: [],
    channelNote: 'Reference only: online renewal requires a commercial photographer and an original, unaltered file. Scanned prints, editing, filters, and AI tools are not accepted.',
    sourceNotes: 'This is the online-renewal digital channel, not the separate paper passport or permanent-residence photo record.',
    conflicts: [],
  },
  {
    slug: 'canada-passport-paper',
    countryCode: 'CA',
    categoryLabel: 'Canadian passport — paper application photo',
    documentChannel: 'paper_print',
    verificationStatus: 'verified',
    launchEnabled: true,
    officialSourceUrl: CA_PASSPORT_SOURCE,
    sourceTitle: 'Immigration, Refugees and Citizenship Canada — Passport photo requirements',
    sourceModifiedDate: '2026-11-25',
    lastVerifiedDate: '2026-12-28',
    printWidthMm: 50,
    printHeightMm: 70,
    printWidthIn: 2,
    printHeightIn: 2.75,
    printPaperRules: 'Professionally printed on plain, high-quality photographic paper; home printing and heavyweight paper are not accepted.',
    headSizeMillimetres: { min: 31, max: 36, definition: 'Chin to crown (top of head).' },
    backgroundColour: 'Plain white or light-coloured',
    copiesRequired: 'Two identical, unaltered photos.',
    recencyLimit: 'Taken no more than 6 months before the application.',
    professionalPhotographerRequired: true,
    originalUnalteredRequired: true,
    diyPhotoPermitted: false,
    backgroundReplacementPermitted: false,
    allowedOperations: [],
    channelNote: 'Reference only: use a commercial photographer or photo studio. Cropping, editing, filters, AI tools, and other alterations are not accepted.',
    sourceNotes: 'Paper and online-renewal digital specifications are different; do not mix them.',
    conflicts: [],
  },
  {
    slug: 'uk-passport-online',
    countryCode: 'GB',
    categoryLabel: 'UK passport — online digital photo',
    documentChannel: 'digital_upload',
    verificationStatus: 'conflict',
    launchEnabled: true,
    officialSourceUrl: UK_PASSPORT_SOURCE,
    additionalSourceUrls: ['https://www.gov.uk/government/publications/photographic-standards/photo-standards-accessible'],
    sourceTitle: 'GOV.UK — Get a passport photo: Digital photos',
    lastVerifiedDate: '2026-12-28',
    digitalMinWidthPx: 600,
    digitalMinHeightPx: 750,
    minFileSize: 50,
    maxFileSize: 10,
    fileSizeUnit: 'KB',
    maxFileSizeUnit: 'MB',
    fileSizeConvention: 'Reference only: source values are at least 50 KB and no more than 10 MB; no byte conversion or export is enabled.',
    backgroundColour: 'Plain light-coloured',
    recencyLimit: 'Taken in the last month; a new photo is required for a new passport.',
    professionalPhotographerRequired: 'unknown',
    originalUnalteredRequired: true,
    diyPhotoPermitted: true,
    backgroundReplacementPermitted: false,
    allowedOperations: [],
    channelNote: 'Reference only: GOV.UK says “Do not crop your photo - it will be done for you.” Self-taken photos must be unaltered by computer software.',
    sourceNotes: 'The checked passport page does not publish a complete pixel maximum or exact output preset, so no crop/export dimensions are inferred.',
    conflicts: ['The customer passport page requires an unaltered photo and says not to crop because GOV.UK will do it. Separate HM Passport Office examiner guidance describes some edited photos and processing workflows. The customer-facing requirements are shown for reference, but the conflict blocks every ApplyKit edit/export operation.'],
  },
  {
    slug: 'uk-visa-permission',
    countryCode: 'GB',
    categoryLabel: 'UK visa or permission — digital face photo',
    documentChannel: 'digital_upload',
    verificationStatus: 'conflict',
    launchEnabled: true,
    officialSourceUrl: UK_VISA_SOURCE,
    additionalSourceUrls: ['https://www.gov.uk/government/publications/photographic-standards/photo-standards-accessible'],
    sourceTitle: 'UK Visas and Immigration — Take a photo of your face for a visa application or permission',
    sourcePublishedDate: '2026-02-12',
    lastVerifiedDate: '2026-12-28',
    digitalMinWidthPx: 600,
    digitalMinHeightPx: 750,
    orientation: 'portrait',
    allowedFormats: ['JPG', 'JPEG'],
    minFileSize: 50,
    maxFileSize: 6,
    fileSizeUnit: 'KB',
    maxFileSizeUnit: 'MB',
    fileSizeConvention: 'Reference only: source values are at least 50 KB and no more than 6 MB; no byte conversion or export is enabled.',
    backgroundColour: 'Plain light-coloured',
    professionalPhotographerRequired: 'unknown',
    originalUnalteredRequired: true,
    diyPhotoPermitted: true,
    backgroundReplacementPermitted: false,
    allowedOperations: [],
    channelNote: 'Reference only: the photo must not be altered, mirrored, or flipped. No third-party crop/export is enabled.',
    sourceNotes: 'This is separate from the UK passport photo record and from other countries’ visa rules.',
    conflicts: ['The customer visa/permission page says the photo must not be altered by software or other means. HM Passport Office examiner guidance version 51, §3.15, can accept some digitally edited photos when likeness is preserved. This is not permission for a customer export; the conflict blocks cropping, resizing, filters, background replacement, retouching, and AI editing.'],
  },
  {
    slug: 'us-passport-book',
    countryCode: 'US',
    categoryLabel: 'U.S. passport book — paper application photo (DS-11/DS-82)',
    documentChannel: 'paper_print',
    verificationStatus: 'verified',
    launchEnabled: true,
    officialSourceUrl: 'https://travel.state.gov/content/travel/en/passports/how-apply/photos.html',
    additionalSourceUrls: [US_PHOTO_SOURCE],
    sourceTitle: 'U.S. Department of State — Passport Photos (paper applications)',
    sourceModifiedDate: '2026-12-15',
    lastVerifiedDate: '2026-12-30',
    printWidthMm: 51,
    printHeightMm: 51,
    printWidthIn: 2,
    printHeightIn: 2,
    printPaperRules: 'Printed on matte or glossy photo-quality paper. Photocopies and digitally scanned prints are not accepted.',
    digitalMinWidthPx: 600,
    digitalMinHeightPx: 600,
    digitalMaxWidthPx: 1200,
    digitalMaxHeightPx: 1200,
    aspectRatio: '1:1',
    orientation: 'square',
    allowedFormats: ['JPEG'],
    scanDpi: 300,
    digitalColour: 'Colour, clear and in focus',
    headSizeMillimetres: { min: 25, max: 35, definition: 'Bottom of chin to top of head (including hair), as printed: 1–1 3/8 inches.' },
    backgroundColour: 'Plain white or off-white, free of shadows, texture, or objects',
    copiesRequired: 'One photograph submitted with the paper application.',
    recencyLimit: 'Taken within the last 6 months and reflecting current appearance.',
    glassesRules: 'Eyeglasses are not allowed. Medical exceptions require a signed note from a doctor with the application.',
    headCoveringRules: 'Hats or head coverings are not allowed except for daily-worn religious attire (signed statement) or medical purposes (signed doctor\u2019s statement); the full face must stay visible with no shadows.',
    professionalPhotographerRequired: false,
    originalUnalteredRequired: true,
    diyPhotoPermitted: true,
    backgroundReplacementPermitted: false,
    allowedOperations: ['crop', 'resize'],
    channelNote: 'Geometric framing only: crop/resize produce the required 2 × 2 inch print format, mirroring the State Department\u2019s own crop tool. Appearance-changing enhancement, filters, retouching, background replacement, or AI edits make the photo unacceptable.',
    sourceNotes: 'Printed rule 1–1 3/8 inches (25–35 mm) chin to crown is consistent across the passport photo page and the DS-11 instructions. The 600–1200 px square output envelope is ApplyKit’s render range for the 2-inch square at 300–600 DPI, matching the State Department’s documented digital image range; it is a rendering envelope, not an official digital-submission rule. The separate online-renewal digital route has different file rules (54 KB–10 MB upload, in-application crop) and is not covered by this preset.',
    conflicts: [],
    excludedConflicts: ['The State Department prohibits digital alteration of the photo; this preset enables only the same geometric crop/resize the Department\u2019s own tool performs, and ApplyKit applies no enhancement or background replacement.'],
  },
  {
    slug: 'france-schengen-visa',
    countryCode: 'FR',
    categoryLabel: 'France / Schengen short-stay visa — ICAO photograph (application file)',
    documentChannel: 'paper_print',
    verificationStatus: 'verified',
    launchEnabled: true,
    officialSourceUrl: 'https://france-visas.gouv.fr/documents/d/france-visas/iso_iec_fv_visa_photograph_requirements_en',
    sourceTitle: 'France-Visas — Schengen visa photograph instructions (official photograph quality sheet)',
    lastVerifiedDate: '2026-12-30',
    printWidthMm: 35,
    printHeightMm: 45,
    printWidthIn: 1.38,
    printHeightIn: 1.77,
    printPaperRules: 'Printed on high-quality photo paper at high resolution and included in the application file presented at the consulate or visa application centre.',
    digitalMinWidthPx: 413,
    digitalMinHeightPx: 531,
    digitalMaxWidthPx: 826,
    digitalMaxHeightPx: 1062,
    aspectRatio: '7:9',
    orientation: 'portrait',
    allowedFormats: ['JPEG'],
    scanDpi: 300,
    digitalColour: 'Colour, in sharp focus and clear, natural skin tones',
    headSizePercent: { min: 70, max: 80, definition: 'Close-up of the head and top of shoulders; the face takes up 70–80% of the photograph.' },
    backgroundColour: 'Plain light-coloured, taken with uniform lighting, no shadows or flash reflections on the face, no red eye',
    copiesRequired: 'Two recent ICAO-format ID photos are listed in the France-Visas application file; always follow the checklist of your application centre (e.g. TLScontact) for the exact count and format.',
    recencyLimit: 'No more than 6 months old and a true likeness on the day of application and collection.',
    glassesRules: 'Allowed only if the eyes remain clearly visible: no flash reflection on the lenses, no tinted lenses, frames must not cover any part of the eyes; lighter frames are recommended.',
    headCoveringRules: 'Not permitted except for religious reasons; the facial features from the bottom of the chin to the top of the forehead and both edges of the face must be clearly shown.',
    professionalPhotographerRequired: false,
    originalUnalteredRequired: 'unknown',
    diyPhotoPermitted: true,
    backgroundReplacementPermitted: false,
    allowedOperations: ['crop', 'resize'],
    channelNote: 'Geometric framing only: crop/resize produce the required print format. The official sheet rejects unnatural skin tones and altered images, so no retouching, beautification, or background replacement is performed. The centre and consulate make the final acceptance decision.',
    sourceNotes: 'The official France-Visas photograph sheet bounds the width at 35–40 mm and enforces the 70–80% face rule; it states no explicit height. ApplyKit uses the standard 35 × 45 mm ICAO print, inside the official width range, with the 70–80% face rule as the enforced metric. The 413 × 531 to 826 × 1062 px output envelope is ApplyKit’s render range for the 35 × 45 mm print at 300–600 DPI — a rendering envelope, not an official digital-submission rule.',
    conflicts: [],
    excludedConflicts: ['Application-centre checklists (e.g. TLScontact France centres) commonly specify 3.5 × 4.5 cm on a plain background; that centre wording is a subset of the official France-Visas sheet and is listed here for clarity, not as a separate authority.'],
  },
];

/**
 * Schengen visa states issue the uniform short-stay visa under the harmonised
 * ICAO photograph standard. France-Visas publishes the official "Schengen visa
 * photograph instructions" sheet, so the verified France preset is the source
 * template for every Schengen state: same 35 × 45 mm ICAO print, same 70–80%
 * face rule, same geometric crop/resize allowance. Each derived record keeps
 * the official France-Visas sheet as its source and directs the applicant to
 * their own consulate or application centre checklist for count and format.
 * Ireland and Cyprus are not in the Schengen area and are deliberately absent.
 */
export const SCHENGEN_VISA_COUNTRY_CODES = [
  'AT', 'BE', 'BG', 'HR', 'CZ', 'DK', 'EE', 'FI', 'DE', 'GR',
  'HU', 'IS', 'IT', 'LV', 'LI', 'LT', 'LU', 'MT', 'NL', 'NO',
  'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE', 'CH',
] as const;

const franceSchengenTemplate = basePhotoSpecs.find((spec) => spec.slug === 'france-schengen-visa');

const schengenPhotoSpecs: LaunchEnabledPhotoSpec[] = franceSchengenTemplate
  ? SCHENGEN_VISA_COUNTRY_CODES.map((countryCode): LaunchEnabledPhotoSpec => ({
      ...franceSchengenTemplate,
      slug: `${countryCode.toLowerCase()}-schengen-visa`,
      countryCode,
      categoryLabel: `${countryName(countryCode)} — Schengen short-stay visa — ICAO photograph (application file)`,
      channelNote: 'Geometric framing only: crop/resize produce the required print format. Schengen states apply the harmonised ICAO photograph standard to the uniform short-stay visa; your consulate or application centre (for example TLScontact or VFS Global) remains authoritative for the exact number of photos, centre-specific wording, and final acceptance. No retouching, beautification, or background replacement is performed.',
      sourceNotes: `${franceSchengenTemplate.sourceNotes} France-Visas publishes the harmonised Schengen photograph instructions that every Schengen state applies to the uniform visa; this record applies that sheet to ${countryName(countryCode)}.`,
    }))
  : [];

export const launchEnabledPhotoSpecs: LaunchEnabledPhotoSpec[] = [...basePhotoSpecs, ...schengenPhotoSpecs];

export function categoriesForCountry(countryCode: string): LaunchEnabledPhotoSpec[] {
  return launchEnabledPhotoSpecs.filter((spec) => spec.countryCode === countryCode);
}

export function photoSpecBySlug(slug: string): LaunchEnabledPhotoSpec | undefined {
  return launchEnabledPhotoSpecs.find((spec) => spec.slug === slug);
}

export function photoSpecCropEnabled(spec: LaunchEnabledPhotoSpec): boolean {
  if (!spec.launchEnabled || spec.verificationStatus !== 'verified' || (spec.conflicts?.length ?? 0) > 0) return false;
  if (!spec.officialSourceUrl.startsWith('https://') || !spec.lastVerifiedDate) return false;
  if (!spec.allowedOperations.includes('crop') || !spec.allowedOperations.includes('resize')) return false;
  if (spec.maxFileSize !== undefined && spec.maxFileSizeBytes === undefined) return false;
  if (spec.minFileSize !== undefined && spec.minFileSizeBytes === undefined) return false;
  try {
    photoSpecOutputDimensions(spec);
    photoSpecOutputFormat(spec);
  } catch {
    return false;
  }
  return true;
}

/**
 * Output preset for the free browser crop tool. Unlike photoSpecCropEnabled —
 * which keeps the paid passport-pack contract strict — every launch-enabled
 * record, including official-requirements reference pages, gets a usable
 * target aspect and pixel size derived from its own published values.
 */
export type PhotoToolPreset = {
  width: number;
  height: number;
  aspect: number;
  /** Where the pixel target came from, shown in the tool. */
  basis: string;
};

export function photoSpecToolPreset(spec: LaunchEnabledPhotoSpec): PhotoToolPreset {
  if (!spec.launchEnabled) throw new Error('This photo record is not published.');
  if (spec.digitalExactWidthPx !== undefined && spec.digitalExactHeightPx !== undefined) {
    return {
      width: spec.digitalExactWidthPx,
      height: spec.digitalExactHeightPx,
      aspect: spec.digitalExactWidthPx / spec.digitalExactHeightPx,
      basis: `exact official digital size ${spec.digitalExactWidthPx} × ${spec.digitalExactHeightPx} px`,
    };
  }
  if (spec.digitalMinWidthPx !== undefined && spec.digitalMinHeightPx !== undefined) {
    return {
      width: spec.digitalMinWidthPx,
      height: spec.digitalMinHeightPx,
      aspect: spec.digitalMinWidthPx / spec.digitalMinHeightPx,
      basis: `official digital minimum ${spec.digitalMinWidthPx} × ${spec.digitalMinHeightPx} px`,
    };
  }
  if (spec.printWidthMm !== undefined && spec.printHeightMm !== undefined) {
    const width = Math.round(spec.printWidthMm / 25.4 * 300);
    const height = Math.round(spec.printHeightMm / 25.4 * 300);
    return {
      width,
      height,
      aspect: spec.printWidthMm / spec.printHeightMm,
      basis: `official print size ${spec.printWidthMm} × ${spec.printHeightMm} mm at 300 dpi (${width} × ${height} px)`,
    };
  }
  throw new Error('This photo record has no published output size to fill from.');
}

/** Millimetre target shown next to the pixel inputs; 300 dpi when the record publishes only pixels. */
export function photoSpecToolMillimetres(spec: LaunchEnabledPhotoSpec): { widthMm: number; heightMm: number; source: string } {
  const preset = photoSpecToolPreset(spec);
  if (spec.printWidthMm !== undefined && spec.printHeightMm !== undefined) {
    return { widthMm: spec.printWidthMm, heightMm: spec.printHeightMm, source: 'official print size' };
  }
  return {
    widthMm: Math.round(preset.width / 300 * 25.4 * 10) / 10,
    heightMm: Math.round(preset.height / 300 * 25.4 * 10) / 10,
    source: `${preset.width} × ${preset.height} px at 300 dpi`,
  };
}

/**
 * Informational notes for records whose official rules sit in tension with
 * browser cropping. Founder direction: show these under the result — never
 * block cropping. The paid passport-pack contract remains strict separately.
 */
export function photoSpecToolCropNotice(spec: LaunchEnabledPhotoSpec): string[] {
  const notes: string[] = [];
  if (photoSpecCropEnabled(spec)) return notes;
  if (spec.verificationStatus === 'conflict' && spec.conflicts?.length) {
    for (const conflict of spec.conflicts) notes.push(`Official-source conflict: ${conflict}`);
  }
  if (spec.originalUnalteredRequired === true) {
    notes.push('The official guidance requires an original, unaltered file. A crop changes the file, so review the official instructions and consider taking a fresh, correctly framed photo instead.');
  }
  if (spec.professionalPhotographerRequired === true) {
    notes.push('The official guidance expects a commercial photographer or studio print (for example, professionally printed photographic paper). Use this crop for sizing reference and have the final photo produced per the official rules.');
  }
  if (spec.diyPhotoPermitted === false && spec.professionalPhotographerRequired !== true) {
    notes.push('The official guidance does not permit self-taken photos for this category; have the final photo produced per the official rules.');
  }
  if (!notes.length) {
    notes.push('This record is published as an official-requirements reference. The crop tool remains available; verify the result against the official source before submitting.');
  }
  return notes;
}

export function photoSpecAspectRatio(spec: LaunchEnabledPhotoSpec): number | undefined {
  if (!spec.aspectRatio) return undefined;
  const match = spec.aspectRatio.match(/^(\d+(?:\.\d+)?)\s*:\s*(\d+(?:\.\d+)?)$/);
  const numerator = Number(match?.[1]);
  const denominator = Number(match?.[2]);
  if (!match || !Number.isFinite(numerator) || !Number.isFinite(denominator) || numerator <= 0 || denominator <= 0) {
    throw new Error(`This photo record has an invalid aspect ratio: ${spec.aspectRatio}.`);
  }
  return numerator / denominator;
}

export function photoSpecOutputDimensions(spec: LaunchEnabledPhotoSpec, requested?: { width: number; height: number }): { width: number; height: number } {
  const exactWidth = spec.digitalExactWidthPx;
  const exactHeight = spec.digitalExactHeightPx;
  if ((exactWidth !== undefined) !== (exactHeight !== undefined)) {
    throw new Error('This photo record has incomplete exact dimensions.');
  }
  let output: { width: number; height: number };
  if (exactWidth !== undefined && exactHeight !== undefined) {
    if (!Number.isInteger(exactWidth) || !Number.isInteger(exactHeight) || exactWidth < 1 || exactHeight < 1) {
      throw new Error('This photo record has invalid exact dimensions.');
    }
    if (requested && (requested.width !== exactWidth || requested.height !== exactHeight)) {
      throw new Error(`This category requires exactly ${exactWidth} × ${exactHeight} pixels.`);
    }
    output = { width: exactWidth, height: exactHeight };
  } else {
    const minWidth = spec.digitalMinWidthPx ?? 1;
    const minHeight = spec.digitalMinHeightPx ?? 1;
    const maxWidth = spec.digitalMaxWidthPx ?? Number.MAX_SAFE_INTEGER;
    const maxHeight = spec.digitalMaxHeightPx ?? Number.MAX_SAFE_INTEGER;
    const width = requested?.width ?? minWidth;
    const height = requested?.height ?? minHeight;
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < minWidth || height < minHeight || width > maxWidth || height > maxHeight) {
      const maximum = maxWidth === Number.MAX_SAFE_INTEGER || maxHeight === Number.MAX_SAFE_INTEGER
        ? 'the source maximum'
        : `${maxWidth} × ${maxHeight}`;
      throw new Error(`Choose dimensions from ${minWidth} × ${minHeight} to ${maximum}.`);
    }
    output = { width, height };
  }

  const aspect = photoSpecAspectRatio(spec);
  if (aspect !== undefined && Math.abs(output.width / output.height - aspect) > 1e-9) {
    throw new Error(`This category requires a ${spec.aspectRatio} aspect ratio; width and height must be ${spec.orientation === 'square' ? 'equal' : 'in the required proportion'}.`);
  }
  return output;
}

export function photoSpecOutputFormat(spec: LaunchEnabledPhotoSpec): 'image/jpeg' | 'image/png' {
  const formats = spec.allowedFormats ?? [];
  if (formats.includes('JPEG') || formats.includes('JPG')) return 'image/jpeg';
  if (formats.includes('PNG')) return 'image/png';
  throw new Error('This browser cannot export a format allowed by this photo record.');
}

export function photoSpecMaxBytes(spec: LaunchEnabledPhotoSpec): number | undefined {
  return spec.maxFileSizeBytes;
}

export function photoSpecMinBytes(spec: LaunchEnabledPhotoSpec): number | undefined {
  return spec.minFileSizeBytes;
}

export const PHOTO_DISCLAIMER =
  'ApplyKit helps with sizing and formatting. It does not guarantee acceptance. The issuing authority makes the final decision. Check the official requirements before submitting.';
