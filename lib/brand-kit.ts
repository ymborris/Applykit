import JSZip from 'jszip';

export type BrandProfile = {
  name: string;
  tagline: string;
  primaryColor: string;
  secondaryColor: string;
  website: string;
  email: string;
};

export const defaultBrandProfile: BrandProfile = {
  name: '',
  tagline: '',
  primaryColor: '#5b4bdb',
  secondaryColor: '#17233c',
  website: '',
  email: '',
};

export type BrandLogo = { name: string; blob: Blob };

function savedColor(value: unknown, fallback: string) {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
}

export function parseBrandProfile(value: unknown): BrandProfile {
  if (!value || typeof value !== 'object') return { ...defaultBrandProfile };
  const candidate = value as Partial<BrandProfile>;
  return {
    name: typeof candidate.name === 'string' ? candidate.name : '',
    tagline: typeof candidate.tagline === 'string' ? candidate.tagline : '',
    primaryColor: savedColor(candidate.primaryColor, defaultBrandProfile.primaryColor),
    secondaryColor: savedColor(candidate.secondaryColor, defaultBrandProfile.secondaryColor),
    website: typeof candidate.website === 'string' ? candidate.website : '',
    email: typeof candidate.email === 'string' ? candidate.email : '',
  };
}

export function validateBrandProfile(profile: BrandProfile) {
  if (!profile.name.trim()) throw new Error('Enter a brand or business name.');
  for (const [label, color] of [['Primary', profile.primaryColor], ['Secondary', profile.secondaryColor]] as const) {
    if (!/^#[0-9a-f]{6}$/i.test(color)) throw new Error(`${label} color must be a six-digit hex color.`);
  }
  if (profile.website && !/^https?:\/\//i.test(profile.website)) throw new Error('Website must start with http:// or https://.');
  if (profile.email && !/^\S+@\S+\.\S+$/.test(profile.email)) throw new Error('Enter a valid contact email or leave it blank.');
}

export function brandToCss(profile: BrandProfile): string {
  return [
    ':root {',
    `  --brand-primary: ${profile.primaryColor};`,
    `  --brand-secondary: ${profile.secondaryColor};`,
    `  --brand-name: ${JSON.stringify(profile.name)};`,
    '}',
    '',
    '.brand { color: var(--brand-secondary); }',
    '.brand-primary { background: var(--brand-primary); color: #fff; }',
    '',
  ].join('\n');
}

export async function createBrandKitZip(profile: BrandProfile, logo?: BrandLogo): Promise<Blob> {
  validateBrandProfile(profile);
  const zip = new JSZip();
  const cleanProfile = {
    ...profile,
    name: profile.name.trim(),
    tagline: profile.tagline.trim(),
    website: profile.website.trim(),
    email: profile.email.trim(),
  };
  zip.file('brand.json', `${JSON.stringify(cleanProfile, null, 2)}\n`);
  zip.file('brand.css', brandToCss(cleanProfile));
  if (logo) {
    const safeName = logo.name.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/^\.+/, '') || 'logo';
    zip.file(`logo/${safeName}`, logo.blob);
  }
  zip.file('README.txt', [
    'ApplyKit Brand Kit',
    '',
    'This pack contains only the brand details and logo you supplied.',
    'Review colors, contact details, and logo usage rights before publishing.',
    'No stock imagery or AI-generated listing content is included.',
  ].join('\n'));
  return zip.generateAsync({ type: 'blob' });
}
