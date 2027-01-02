import JSZip from 'jszip';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { closeImageSource, imageHeight, imageWidth, loadImageFile } from '@/lib/image';
import { blobFromBytes } from '@/lib/blob';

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

function escapeXml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[character] ?? character);
}

function brandInitials(name: string): string {
  const initials = name.trim().split(/\s+/).filter(Boolean).map((word) => word[0]).slice(0, 2).join('').toUpperCase();
  return initials || 'AK';
}

/** A scalable, editable starting mark; the uploaded original is kept separately. */
export function brandMarkSvg(profile: BrandProfile): string {
  const initials = escapeXml(brandInitials(profile.name));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" role="img" aria-label="${escapeXml(profile.name)} brand mark"><rect width="256" height="256" rx="48" fill="${profile.secondaryColor}"/><rect x="18" y="18" width="220" height="220" rx="36" fill="${profile.primaryColor}"/><text x="128" y="151" text-anchor="middle" font-family="Arial, sans-serif" font-size="92" font-weight="700" fill="#ffffff">${initials}</text></svg>`;
}

export function brandToCss(profile: BrandProfile): string {
  return [
    ':root {',
    `  --brand-primary: ${profile.primaryColor};`,
    `  --brand-secondary: ${profile.secondaryColor};`,
    `  --brand-name: ${JSON.stringify(profile.name)};`,
    '  --brand-logo: url("./logo/brand-mark.svg");',
    '  --brand-favicon: url("./favicon/favicon.ico");',
    '}',
    '',
    '.brand { color: var(--brand-secondary); font-family: Arial, sans-serif; }',
    '.brand-primary { background: var(--brand-primary); color: #fff; }',
    '.brand-secondary { background: var(--brand-secondary); color: #fff; }',
    '.brand-button { display: inline-block; padding: 10px 16px; border: 0; border-radius: 8px; background: var(--brand-primary); color: #fff; cursor: pointer; }',
    '.brand-logo { display: block; max-width: 100%; height: auto; }',
    '.brand-favicon { width: 32px; height: 32px; }',
    '',
  ].join('\n');
}

function concatBytes(parts: Uint8Array[]): Uint8Array {
  const result = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let offset = 0;
  for (const part of parts) { result.set(part, offset); offset += part.length; }
  return result;
}

function uint16(value: number, littleEndian = false): Uint8Array {
  const result = new Uint8Array(2);
  new DataView(result.buffer).setUint16(0, value, littleEndian);
  return result;
}

function uint32(value: number): Uint8Array {
  const result = new Uint8Array(4);
  new DataView(result.buffer).setUint32(0, value >>> 0, false);
  return result;
}

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of data) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function adler32(data: Uint8Array): number {
  let first = 1;
  let second = 0;
  for (const byte of data) {
    first = (first + byte) % 65521;
    second = (second + first) % 65521;
  }
  return ((second << 16) | first) >>> 0;
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const typeBytes = new TextEncoder().encode(type);
  const checksumInput = concatBytes([typeBytes, data]);
  return concatBytes([uint32(data.length), typeBytes, data, uint32(crc32(checksumInput))]);
}

/** Store-block zlib keeps this encoder dependency-free in browser and Node tests. */
function zlibStore(data: Uint8Array): Uint8Array {
  const parts: Uint8Array[] = [new Uint8Array([0x78, 0x01])];
  let offset = 0;
  do {
    const length = Math.min(65535, data.length - offset);
    const final = offset + length >= data.length;
    const header = new Uint8Array(5);
    header[0] = final ? 1 : 0;
    new DataView(header.buffer).setUint16(1, length, true);
    new DataView(header.buffer).setUint16(3, (~length) & 0xffff, true);
    parts.push(header, data.subarray(offset, offset + length));
    offset += length;
  } while (offset < data.length);
  parts.push(uint32(adler32(data)));
  return concatBytes(parts);
}

function encodePng(width: number, height: number, rgba: Uint8Array): Uint8Array {
  const stride = width * 4;
  const raw = new Uint8Array((stride + 1) * height);
  for (let row = 0; row < height; row += 1) {
    const target = row * (stride + 1);
    raw[target] = 0; // PNG filter: None
    raw.set(rgba.subarray(row * stride, (row + 1) * stride), target + 1);
  }
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, width, false);
  view.setUint32(4, height, false);
  header[8] = 8; // bit depth
  header[9] = 6; // RGBA
  return concatBytes([
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', zlibStore(raw)),
    pngChunk('IEND', new Uint8Array()),
  ]);
}

function colorChannels(hex: string): [number, number, number] {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function fallbackFavicon(profile: BrandProfile, size = 64): Uint8Array {
  const primary = colorChannels(profile.primaryColor);
  const secondary = colorChannels(profile.secondaryColor);
  const rgba = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const nx = x / size;
      const ny = y / size;
      const inMark = nx > 0.18 && nx < 0.82 && ny > 0.18 && ny < 0.82
        && (nx < ny + 0.18 && nx > ny - 0.18 || nx > 0.42 && nx < 0.58);
      const color = inMark ? secondary : primary;
      const offset = (y * size + x) * 4;
      rgba[offset] = color[0]; rgba[offset + 1] = color[1]; rgba[offset + 2] = color[2]; rgba[offset + 3] = 255;
    }
  }
  return encodePng(size, size, rgba);
}

/** Renders the uploaded logo (or a deterministic fallback) as square PNG bytes. */
async function renderBrandPng(profile: BrandProfile, logo: BrandLogo | undefined, size: number): Promise<Uint8Array> {
  if (logo && typeof window !== 'undefined' && typeof document !== 'undefined') {
    let source: Awaited<ReturnType<typeof loadImageFile>> | null = null;
    try {
      source = await loadImageFile(logo.blob);
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const context = canvas.getContext('2d');
      if (context) {
        context.fillStyle = '#ffffff';
        context.fillRect(0, 0, size, size);
        const scale = Math.min((size - 8) / imageWidth(source), (size - 8) / imageHeight(source));
        const width = Math.max(1, imageWidth(source) * scale);
        const height = Math.max(1, imageHeight(source) * scale);
        context.drawImage(source, (size - width) / 2, (size - height) / 2, width, height);
        return encodePng(size, size, new Uint8Array(context.getImageData(0, 0, size, size).data));
      }
    } catch {
      // fall through to the deterministic fallback
    } finally {
      if (source) closeImageSource(source);
    }
  }
  return fallbackFavicon(profile, size);
}

async function faviconFromLogo(logo: BrandLogo, size = 64): Promise<Uint8Array | null> {
  if (typeof window === 'undefined' || typeof document === 'undefined') return null;
  let source: Awaited<ReturnType<typeof loadImageFile>> | null = null;
  try {
    source = await loadImageFile(logo.blob);
    const canvas = document.createElement('canvas');
    canvas.width = size; canvas.height = size;
    const context = canvas.getContext('2d');
    if (!context) return null;
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, size, size);
    const scale = Math.min((size - 8) / imageWidth(source), (size - 8) / imageHeight(source));
    const width = Math.max(1, imageWidth(source) * scale);
    const height = Math.max(1, imageHeight(source) * scale);
    context.drawImage(source, (size - width) / 2, (size - height) / 2, width, height);
    return encodePng(size, size, new Uint8Array(context.getImageData(0, 0, size, size).data));
  } catch {
    return null;
  } finally {
    if (source) closeImageSource(source);
  }
}

function icoFromPng(png: Uint8Array, size: number): Uint8Array {
  const header = new Uint8Array(22);
  const view = new DataView(header.buffer);
  view.setUint16(2, 1, true); // ICO image type
  view.setUint16(4, 1, true); // one image
  header[6] = size >= 256 ? 0 : size;
  header[7] = size >= 256 ? 0 : size;
  view.setUint16(10, 1, true); // planes
  view.setUint16(12, 32, true); // bits per pixel
  view.setUint32(14, png.length, true);
  view.setUint32(18, 22, true);
  return concatBytes([header, png]);
}

async function createFaviconAssets(profile: BrandProfile, logo?: BrandLogo) {
  const png = (logo ? await faviconFromLogo(logo) : null) ?? fallbackFavicon(profile);
  return { png, ico: icoFromPng(png, 64), svg: brandMarkSvg(profile) };
}

export function brandPaletteExports(profile: BrandProfile) {
  const [r1, g1, b1] = colorChannels(profile.primaryColor);
  const [r2, g2, b2] = colorChannels(profile.secondaryColor);
  return {
    css: [
      ':root {',
      `  --brand-primary: ${profile.primaryColor};`,
      `  --brand-secondary: ${profile.secondaryColor};`,
      '}',
      '',
    ].join('\n'),
    hex: `${profile.primaryColor}\n${profile.secondaryColor}\n`,
    rgb: `rgb(${r1}, ${g1}, ${b1})\nrgb(${r2}, ${g2}, ${b2})\n`,
  };
}

function bannerTextLayout(height: number) {
  return {
    nameSize: Math.round(Math.min(96, Math.max(30, height * 0.34))),
    taglineSize: Math.round(Math.min(40, Math.max(14, height * 0.17))),
    siteSize: Math.round(Math.min(26, Math.max(11, height * 0.12))),
    pad: Math.round(Math.max(24, height * 0.14)),
  };
}

/** Editable channel banner at the platform's commonly published pixel size. */
export function brandChannelBannerSvg(profile: BrandProfile, channel: keyof typeof BANNER_CHANNELS, safeGuide = false): string {
  const { width, height, safe } = BANNER_CHANNELS[channel];
  const layout = bannerTextLayout(height);
  const name = escapeXml(profile.name.trim() || 'Your brand');
  const tagline = escapeXml(profile.tagline.trim() || 'Your tagline');
  const website = escapeXml(profile.website.trim() || 'yourwebsite.example');
  const usable = safeGuide ? safe : { width, height, x: 0, y: 0 };
  const baselineName = usable.y + usable.height / 2 + layout.nameSize * 0.32;
  const guide = safeGuide
    ? `<rect x="${safe.x}" y="${safe.y}" width="${safe.width}" height="${safe.height}" fill="none" stroke="#ffffff" stroke-dasharray="10 8" stroke-width="3" opacity="0.85"/><text x="${safe.x + 8}" y="${safe.y + safe.height - 12}" font-family="Arial, sans-serif" font-size="18" fill="#ffffff" opacity="0.9">SAFE AREA ${safe.width}×${safe.height}</text>`
    : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${name} ${escapeXml(BANNER_CHANNELS[channel].label)} banner"><rect width="${width}" height="${height}" fill="${profile.secondaryColor}"/><rect x="${usable.x}" y="${usable.y}" width="${usable.width}" height="${usable.height}" fill="${profile.primaryColor}" opacity="${safeGuide ? 0.25 : 0.96}"/><rect x="${usable.x + layout.pad}" y="${usable.y + layout.pad / 2}" width="${Math.round(layout.pad * 1.6)}" height="${usable.height - layout.pad}" fill="#ffffff" opacity="0.12"/><text x="${usable.x + layout.pad * 2}" y="${baselineName}" font-family="Arial, sans-serif" font-size="${layout.nameSize}" font-weight="700" fill="#ffffff">${name}</text><text x="${usable.x + layout.pad * 2}" y="${baselineName + layout.taglineSize * 1.6}" font-family="Arial, sans-serif" font-size="${layout.taglineSize}" fill="#ffffff" opacity="0.92">${tagline}</text><text x="${usable.x + layout.pad * 2}" y="${usable.y + usable.height - layout.pad * 0.8}" font-family="Arial, sans-serif" font-size="${layout.siteSize}" fill="#ffffff" opacity="0.85">${website}</text>${guide}</svg>`;
}

/** Square circular profile/avatar image as editable SVG with initials. */
export function brandProfileSvg(profile: BrandProfile): string {
  const initials = escapeXml(brandInitials(profile.name));
  const name = escapeXml(profile.name.trim() || 'Your brand');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400" role="img" aria-label="${name} profile image"><circle cx="200" cy="200" r="200" fill="${profile.secondaryColor}"/><circle cx="200" cy="200" r="164" fill="${profile.primaryColor}"/><text x="200" y="${initials.length > 1 ? 236 : 248}" text-anchor="middle" font-family="Arial, sans-serif" font-size="${initials.length > 1 ? 120 : 150}" font-weight="700" fill="#ffffff">${initials}</text></svg>`;
}

/** Rounded-square app icon as editable SVG. */
export function brandAppIconSvg(profile: BrandProfile): string {
  const initials = escapeXml(brandInitials(profile.name));
  const name = escapeXml(profile.name.trim() || 'Your brand');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512" role="img" aria-label="${name} app icon"><rect width="512" height="512" rx="112" fill="${profile.secondaryColor}"/><rect x="36" y="36" width="440" height="440" rx="92" fill="${profile.primaryColor}"/><text x="256" y="322" text-anchor="middle" font-family="Arial, sans-serif" font-size="180" font-weight="700" fill="#ffffff">${initials}</text></svg>`;
}

/** Semi-transparent watermark: editable SVG text plus a PNG corner tile. */
export function brandWatermarkSvg(profile: BrandProfile): string {
  const name = escapeXml(profile.name.trim() || 'Your brand');
  const website = escapeXml(profile.website.trim() || '');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="560" height="140" viewBox="0 0 560 140" role="img" aria-label="${name} watermark"><rect x="14" y="14" width="120" height="112" rx="20" fill="${profile.primaryColor}" opacity="0.22"/><circle cx="74" cy="70" r="34" fill="${profile.secondaryColor}" opacity="0.24"/><text x="156" y="66" font-family="Arial, sans-serif" font-size="42" font-weight="700" fill="${profile.secondaryColor}" opacity="0.3">${name}</text>${website ? `<text x="156" y="106" font-family="Arial, sans-serif" font-size="24" fill="${profile.secondaryColor}" opacity="0.26">${website}</text>` : ''}</svg>`;
}

/** Low-opacity diagonal-stripe tile PNG for photo watermarks (no text raster). */
function watermarkTilePng(profile: BrandProfile, width = 480, height = 160): Uint8Array {
  const primary = colorChannels(profile.primaryColor);
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const offset = (y * width + x) * 4;
      const stripe = (x + y) % 96 < 26;
      rgba[offset] = primary[0];
      rgba[offset + 1] = primary[1];
      rgba[offset + 2] = primary[2];
      rgba[offset + 3] = stripe ? 46 : 0;
    }
  }
  return encodePng(width, height, rgba);
}

/** Professional HTML email signature using the brand colors. */
export function brandEmailSignatureHtml(profile: BrandProfile): string {
  const name = escapeHtmlText(profile.name.trim() || 'Your name');
  const tagline = escapeHtmlText(profile.tagline.trim());
  const website = escapeHtmlText(profile.website.trim());
  const email = escapeHtmlText(profile.email.trim());
  return [
    '<table cellpadding="0" cellspacing="0" style="font-family: Arial, sans-serif; font-size: 13px; color: #1f2937;">',
    '<tr>',
    `<td style="border-left: 4px solid ${profile.primaryColor}; padding-left: 14px;">`,
    `<div style="font-size: 15px; font-weight: bold; color: ${profile.secondaryColor};">${name}</div>`,
    tagline ? `<div style="color: ${profile.primaryColor};">${tagline}</div>` : '',
    website ? `<div><a href="${website}" style="color: ${profile.primaryColor}; text-decoration: none;">${website}</a></div>` : '',
    email ? `<div><a href="mailto:${email}" style="color: #6b7280; text-decoration: none;">${email}</a></div>` : '',
    '</td>',
    '</tr>',
    '</table>',
  ].filter(Boolean).join('\n');
}

function escapeHtmlText(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export const BANNER_CHANNELS = {
  youtube: { label: 'YouTube', width: 2560, height: 1440, safe: { x: 507, y: 508, width: 1546, height: 424 } },
  x: { label: 'X (Twitter)', width: 1500, height: 500, safe: { x: 60, y: 60, width: 1380, height: 380 } },
  facebook: { label: 'Facebook', width: 820, height: 312, safe: { x: 40, y: 40, width: 740, height: 232 } },
  linkedin: { label: 'LinkedIn', width: 1584, height: 396, safe: { x: 60, y: 60, width: 1464, height: 276 } },
  etsy: { label: 'Etsy', width: 1600, height: 400, safe: { x: 60, y: 60, width: 1480, height: 280 } },
  shopify: { label: 'Shopify', width: 1200, height: 300, safe: { x: 50, y: 50, width: 1100, height: 200 } },
} as const;

export async function createBrandKitZip(profile: BrandProfile, logo?: BrandLogo): Promise<Blob> {
  validateBrandProfile(profile);
  const cleanProfile = {
    ...profile,
    name: profile.name.trim(),
    tagline: profile.tagline.trim(),
    website: profile.website.trim(),
    email: profile.email.trim(),
  };
  const favicon = await createFaviconAssets(cleanProfile, logo);
  const [profile400, profile800, appleIcon, icon192, icon512, appIcon512] = await Promise.all([
    renderBrandPng(cleanProfile, logo, 400),
    renderBrandPng(cleanProfile, logo, 800),
    renderBrandPng(cleanProfile, logo, 180),
    renderBrandPng(cleanProfile, logo, 192),
    renderBrandPng(cleanProfile, logo, 512),
    renderBrandPng(cleanProfile, logo, 512),
  ]);
  const palette = brandPaletteExports(cleanProfile);
  const zip = new JSZip();
  const safeName = logo?.name.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/^\.+/, '') || 'logo';
  const assets = {
    logo: logo ? `logo/${safeName}` : 'logo/brand-mark.svg',
    brandMark: 'logo/brand-mark.svg',
    favicon: 'favicon/favicon.ico',
    faviconPng: 'favicon/favicon.png',
    faviconSvg: 'favicon/favicon.svg',
    profileImages: 'profile/',
    appIcon: 'app-icon/app-icon.svg',
    banners: 'banners/',
    watermark: 'watermark/watermark.svg',
    emailSignature: 'email/email-signature.html',
    colors: 'colors.json',
    colorsCss: 'colors.css',
    colorsHex: 'colors.hex.txt',
    colorsRgb: 'colors.rgb.txt',
    css: 'brand.css',
  };
  zip.file('brand.json', `${JSON.stringify({ ...cleanProfile, assets }, null, 2)}\n`);
  zip.file('brand.css', brandToCss(cleanProfile));
  zip.file('colors.json', `${JSON.stringify({ primary: cleanProfile.primaryColor, secondary: cleanProfile.secondaryColor }, null, 2)}\n`);
  zip.file('colors.css', palette.css);
  zip.file('colors.hex.txt', palette.hex);
  zip.file('colors.rgb.txt', palette.rgb);
  zip.file('logo/brand-mark.svg', brandMarkSvg(cleanProfile));
  zip.file('favicon.ico', favicon.ico);
  zip.file('favicon.png', favicon.png);
  zip.file('favicon.svg', favicon.svg);
  zip.file('favicon/favicon.ico', favicon.ico);
  zip.file('favicon/favicon.png', favicon.png);
  zip.file('favicon/favicon.svg', favicon.svg);
  zip.file('favicon/apple-touch-icon.png', appleIcon);
  zip.file('favicon/icon-192.png', icon192);
  zip.file('favicon/icon-512.png', icon512);
  zip.file('profile/profile.svg', brandProfileSvg(cleanProfile));
  zip.file('profile/profile-400.png', profile400);
  zip.file('profile/profile-800.png', profile800);
  zip.file('app-icon/app-icon.svg', brandAppIconSvg(cleanProfile));
  zip.file('app-icon/app-icon-512.png', appIcon512);
  for (const channel of Object.keys(BANNER_CHANNELS) as Array<keyof typeof BANNER_CHANNELS>) {
    zip.file(`banners/${channel}-banner.svg`, brandChannelBannerSvg(cleanProfile, channel));
    zip.file(`banners/${channel}-safe-area-guide.svg`, brandChannelBannerSvg(cleanProfile, channel, true));
  }
  zip.file('banners/BANNERS.txt', [
    'Standard-size editable channel banners (SVG):',
    ...Object.entries(BANNER_CHANNELS).map(([channel, spec]) => `${channel}: ${spec.width}×${spec.height} px (${spec.label}) — text sits inside the ${spec.safe.width}×${spec.safe.height} safe area; a separate ${channel}-safe-area-guide.svg shows the guides.`),
    '',
    'Sizes are the platforms\' commonly published banner dimensions at the time of packaging. Verify each platform\'s current requirements before uploading.',
  ].join('\n'));
  zip.file('watermark/watermark.svg', brandWatermarkSvg(cleanProfile));
  zip.file('watermark/watermark-tile.png', watermarkTilePng(cleanProfile));
  zip.file('email/email-header.svg', brandChannelBannerSvg(cleanProfile, 'shopify'));
  zip.file('email/email-signature.html', brandEmailSignatureHtml(cleanProfile));
  if (logo) zip.file(`logo/${safeName}`, logo.blob);
  zip.file('README.txt', [
    'ApplyKit Brand Kit',
    '',
    'Contents: original logo (when supplied), editable SVG brand mark, profile/avatar images (SVG + PNG), app icon, full favicon set (PNG/ICO/SVG, apple-touch, 192/512), six standard-size channel banners with safe-area guides (YouTube, X, Facebook, LinkedIn, Etsy, Shopify), watermark (SVG + PNG tile), email header and HTML signature, palette exports (JSON, CSS, HEX, RGB), CSS, and brand metadata.',
    'The SVG assets are generated starting points. Replace them with final artwork if needed.',
    'Review colors, contact details, favicon rendering, and logo usage rights before publishing.',
    'All assets were packaged locally; no stock imagery or AI-generated listing content is included.',
  ].join('\n'));
  return zip.generateAsync({ type: 'blob' });
}

/** Photo-placeholder or typography-led editable template canvas. */
function templateSvg(profile: BrandProfile, kind: 'social' | 'listing' | 'banner', variant: 'photo' | 'text'): string {
  const width = kind === 'banner' ? 1200 : 1200;
  const height = kind === 'banner' ? 630 : 1200;
  const name = escapeXml(profile.name.trim() || 'Your brand');
  const tagline = escapeXml(profile.tagline.trim() || 'Your tagline');
  const website = escapeXml(profile.website.trim() || 'yourwebsite.example');
  const title = kind === 'listing' ? 'LISTING TEMPLATE' : kind === 'social' ? 'SOCIAL TEMPLATE' : 'BANNER TEMPLATE';
  const photoBox = variant === 'photo'
    ? `<rect x="70" y="${kind === 'banner' ? 150 : 430}" width="500" height="${kind === 'banner' ? 340 : 500}" rx="18" fill="#ffffff" opacity="0.16"/><text x="320" y="${kind === 'banner' ? 330 : 690}" text-anchor="middle" font-family="Arial, sans-serif" font-size="26" fill="#ffffff" opacity="0.9">PLACE YOUR PHOTO HERE</text>`
    : `<text x="70" y="${kind === 'banner' ? 400 : 700}" font-family="Arial, sans-serif" font-size="56" font-weight="700" fill="#ffffff" opacity="0.95">HEADLINE GOES HERE</text><text x="70" y="${kind === 'banner' ? 450 : 760}" font-family="Arial, sans-serif" font-size="30" fill="#ffffff" opacity="0.85">Two lines of supporting copy sit here.</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${name} ${title} (${variant} variant)"><rect width="${width}" height="${height}" fill="${profile.secondaryColor}"/><rect x="40" y="40" width="${width - 80}" height="${height - 80}" rx="24" fill="${profile.primaryColor}"/><text x="70" y="110" font-family="Arial, sans-serif" font-size="24" font-weight="700" fill="#ffffff" letter-spacing="4">${title} — ${variant.toUpperCase()} VARIANT</text><text x="70" y="${kind === 'banner' ? 210 : 300}" font-family="Arial, sans-serif" font-size="64" font-weight="700" fill="#ffffff">${name}</text><text x="70" y="${kind === 'banner' ? 260 : 360}" font-family="Arial, sans-serif" font-size="32" fill="#ffffff" opacity="0.92">${tagline}</text>${photoBox}<text x="70" y="${height - 80}" font-family="Arial, sans-serif" font-size="24" fill="#ffffff" opacity="0.85">${website}</text></svg>`;
}

function expandedBrandSvg(profile: BrandProfile, kind: 'banner' | 'social' | 'listing'): string {
  const width = kind === 'banner' ? 1200 : 1200;
  const height = kind === 'banner' ? 630 : 1200;
  const name = escapeXml(profile.name.trim() || 'Your brand');
  const tagline = escapeXml(profile.tagline.trim() || 'Your tagline');
  const website = escapeXml(profile.website.trim() || 'yourwebsite.example');
  const title = kind === 'listing' ? 'LISTING TEMPLATE' : kind === 'social' ? 'SOCIAL TEMPLATE' : 'BRAND BANNER';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${name} ${title}"><rect width="${width}" height="${height}" fill="${profile.secondaryColor}"/><rect x="48" y="48" width="${width - 96}" height="${height - 96}" rx="28" fill="${profile.primaryColor}"/><text x="90" y="150" font-family="Arial, sans-serif" font-size="28" font-weight="700" fill="#ffffff" letter-spacing="4">${title}</text><text x="90" y="${kind === 'banner' ? 300 : 420}" font-family="Arial, sans-serif" font-size="72" font-weight="700" fill="#ffffff">${name}</text><text x="90" y="${kind === 'banner' ? 370 : 490}" font-family="Arial, sans-serif" font-size="34" fill="#ffffff">${tagline}</text><text x="90" y="${height - 100}" font-family="Arial, sans-serif" font-size="28" fill="#ffffff">${website}</text></svg>`;
}

function cleanWinAnsi(value: string): string {
  return value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7E]/g, ' ');
}

function brandBusinessCardPdf(profile: BrandProfile): Promise<Blob> {
  return buildSmallPdf(profile, [
    { page: [252, 144], draws: [
      { type: 'rect', x: 0, y: 0, width: 252, height: 144, color: profile.secondaryColor },
      { type: 'rect', x: 0, y: 0, width: 252, height: 34, color: profile.primaryColor },
      { type: 'text', text: profile.name || 'Your brand', x: 14, y: 24, size: 15, bold: true, color: '#ffffff' },
      { type: 'text', text: profile.tagline || 'Your tagline', x: 14, y: 56, size: 8, color: '#ffffff' },
      { type: 'text', text: profile.website || 'yourwebsite.example', x: 14, y: 104, size: 8, color: '#ffffff' },
      { type: 'text', text: profile.email || '', x: 14, y: 118, size: 8, color: '#ffffff' },
    ] },
    { page: [252, 144], draws: [
      { type: 'rect', x: 0, y: 0, width: 252, height: 144, color: '#ffffff' },
      { type: 'rect', x: 12, y: 12, width: 228, height: 120, color: profile.primaryColor },
      { type: 'text', text: profile.name || 'Your brand', x: 26, y: 66, size: 12, bold: true, color: '#ffffff' },
      { type: 'text', text: profile.website || '', x: 26, y: 86, size: 8, color: '#ffffff' },
    ] },
  ], `${profile.name || 'Brand'} — business card`);
}

function brandInvoiceHeaderPdf(profile: BrandProfile): Promise<Blob> {
  return buildSmallPdf(profile, [
    { page: [595, 842], draws: [
      { type: 'rect', x: 0, y: 752, width: 595, height: 90, color: profile.primaryColor },
      { type: 'text', text: profile.name || 'Your brand', x: 40, y: 806, size: 18, bold: true, color: '#ffffff' },
      { type: 'text', text: `${profile.tagline || ''}${profile.website ? ` · ${profile.website}` : ''}${profile.email ? ` · ${profile.email}` : ''}`.trim() || 'Invoice header', x: 40, y: 786, size: 8.5, color: '#ffffff' },
      { type: 'text', text: 'INVOICE', x: 452, y: 806, size: 16, bold: true, color: '#ffffff' },
      { type: 'text', text: 'Invoice number: ____________', x: 40, y: 720, size: 10 },
      { type: 'text', text: 'Date: ____________', x: 40, y: 700, size: 10 },
      { type: 'text', text: 'Bill to: ____________', x: 40, y: 680, size: 10 },
      { type: 'text', text: 'Description                    Qty        Unit price        Amount', x: 40, y: 640, size: 10, bold: true },
      { type: 'text', text: '____________________________  ____  ____________  ____________', x: 40, y: 620, size: 10 },
      { type: 'text', text: '____________________________  ____  ____________  ____________', x: 40, y: 600, size: 10 },
      { type: 'text', text: 'Total: ____________________', x: 40, y: 570, size: 11, bold: true },
      { type: 'text', text: 'Payment details: ________________________________', x: 40, y: 540, size: 10 },
      { type: 'text', text: 'Thank you for your business.', x: 40, y: 80, size: 9 },
    ] },
  ], `${profile.name || 'Brand'} — invoice header`);
}

type PdfDraw =
  | { type: 'rect'; x: number; y: number; width: number; height: number; color: string }
  | { type: 'text'; text: string; x: number; y: number; size: number; bold?: boolean; color?: string };

async function buildSmallPdf(profile: BrandProfile, pages: Array<{ page: [number, number]; draws: PdfDraw[] }>, title: string): Promise<Blob> {
  const document = await PDFDocument.create();
  document.setTitle(title);
  document.setProducer('ApplyKit browser-local brand tool');
  const regular = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);
  const toRgb = (hex: string) => {
    const [r, g, b] = colorChannels(/^#[0-9a-f]{6}$/i.test(hex) ? hex : '#000000');
    return rgb(r / 255, g / 255, b / 255);
  };
  for (const spec of pages) {
    const page = document.addPage(spec.page);
    for (const draw of spec.draws) {
      if (draw.type === 'rect') page.drawRectangle({ x: draw.x, y: draw.y, width: draw.width, height: draw.height, color: toRgb(draw.color) });
      else page.drawText(cleanWinAnsi(draw.text), { x: draw.x, y: draw.y, size: draw.size, font: draw.bold ? bold : regular, color: toRgb(draw.color ?? profile.secondaryColor) });
    }
  }
  return blobFromBytes(await document.save());
}

async function expandedBrandGuidelinesPdf(profile: BrandProfile): Promise<Blob> {
  const document = await PDFDocument.create();
  document.setTitle(`${profile.name || 'Brand'} — ApplyKit guidelines`);
  const regular = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);
  const page = document.addPage([595, 842]);
  const lines = [
    ['BRAND GUIDELINES', bold, 24],
    [profile.name || 'Your brand', bold, 18],
    [profile.tagline || 'Your tagline', regular, 12],
    ['', regular, 10],
    [`Primary color: ${profile.primaryColor}`, regular, 11],
    [`Secondary color: ${profile.secondaryColor}`, regular, 11],
    [`Website: ${profile.website || 'Not provided'}`, regular, 11],
    [`Contact: ${profile.email || 'Not provided'}`, regular, 11],
    ['', regular, 10],
    ['ASSET SIZES IN THIS PACK', bold, 15],
    ['Banners: YouTube 2560x1440 (safe 1546x424), X 1500x500,', regular, 10],
    ['Facebook 820x312, LinkedIn 1584x396, Etsy 1600x400, Shopify 1200x300.', regular, 10],
    ['Profile images: 400/800 px square. Favicons: 64 PNG, 180 touch,', regular, 10],
    ['192/512 icons, ICO. App icon: 512 px. Business card: 3.5x2 in.', regular, 10],
    ['', regular, 10],
    ['USAGE NOTES', bold, 15],
    ['Use the supplied SVG assets as editable starting points. Review contrast,', regular, 11],
    ['legibility, cropping, and platform requirements before publishing.', regular, 11],
    ['Only use logos, imagery, and text you own or are licensed to use.', regular, 11],
    ['The expanded pack contains photo/text banner and social variants, a', regular, 11],
    ['business card, an invoice header, and this guide.', regular, 11],
    ['ApplyKit does not guarantee marketplace acceptance or trademark clearance.', regular, 11],
    ['Banner sizes are commonly published platform dimensions; verify current', regular, 11],
    ['requirements before uploading.', regular, 11],
  ] as const;
  let y = 790;
  for (const [text, font, size] of lines) {
    page.drawText(cleanWinAnsi(text), { x: 48, y, size, font, color: rgb(0.09, 0.14, 0.24) });
    y -= size + 10;
  }
  page.drawRectangle({ x: 48, y: 90, width: 499, height: 8, color: rgb(0.36, 0.29, 0.86) });
  return blobFromBytes(await document.save());
}

/** Basic kit remains free; this wrapper adds the paid Seller Studio assets. */
export async function createExpandedBrandKitZip(profile: BrandProfile, logo?: BrandLogo): Promise<Blob> {
  validateBrandProfile(profile);
  const basic = await JSZip.loadAsync(await createBrandKitZip(profile, logo));
  const zip = new JSZip();
  for (const [name, file] of Object.entries(basic.files)) {
    if (!file.dir) zip.file(name, await file.async('uint8array'));
  }
  zip.file('banners/brand-banner.svg', expandedBrandSvg(profile, 'banner'));
  zip.file('templates/brand-social-template.svg', expandedBrandSvg(profile, 'social'));
  zip.file('templates/listing-template.svg', expandedBrandSvg(profile, 'listing'));
  zip.file('templates/banner-photo-template.svg', templateSvg(profile, 'banner', 'photo'));
  zip.file('templates/banner-text-template.svg', templateSvg(profile, 'banner', 'text'));
  zip.file('templates/brand-social-photo-template.svg', templateSvg(profile, 'social', 'photo'));
  zip.file('templates/brand-social-text-template.svg', templateSvg(profile, 'social', 'text'));
  zip.file('templates/listing-text-template.svg', templateSvg(profile, 'listing', 'text'));
  zip.file('business-card/business-card.svg', businessCardSvg(profile));
  zip.file('business-card/business-card.pdf', await brandBusinessCardPdf(profile));
  zip.file('invoice/invoice-header.svg', invoiceHeaderSvg(profile));
  zip.file('invoice/invoice-header.pdf', await brandInvoiceHeaderPdf(profile));
  zip.file('guidelines/brand-guidelines.pdf', await expandedBrandGuidelinesPdf(profile));
  zip.file('EXPANDED_README.txt', [
    'ApplyKit Expanded Brand Kit',
    '',
    'Includes the free basic Brand Kit plus photo/text banner and social template variants, a business card (SVG + print PDF), an invoice header (SVG + PDF), and a guidelines PDF.',
    'Templates are starting assets, not platform-compliance guarantees. Review all text and usage rights.',
  ].join('\n'));
  return zip.generateAsync({ type: 'blob' });
}

function businessCardSvg(profile: BrandProfile): string {
  const name = escapeXml(profile.name.trim() || 'Your brand');
  const tagline = escapeXml(profile.tagline.trim() || 'Your tagline');
  const website = escapeXml(profile.website.trim() || 'yourwebsite.example');
  const email = escapeXml(profile.email.trim());
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1050" height="600" viewBox="0 0 1050 600" role="img" aria-label="${name} business card"><rect width="1050" height="600" fill="${profile.secondaryColor}"/><rect width="1050" height="140" fill="${profile.primaryColor}"/><text x="42" y="86" font-family="Arial, sans-serif" font-size="44" font-weight="700" fill="#ffffff">${name}</text><text x="42" y="230" font-family="Arial, sans-serif" font-size="26" fill="#ffffff">${tagline}</text><text x="42" y="500" font-family="Arial, sans-serif" font-size="24" fill="#ffffff">${website}</text>${email ? `<text x="42" y="540" font-family="Arial, sans-serif" font-size="24" fill="#ffffff">${email}</text>` : ''}<text x="740" y="560" font-family="Arial, sans-serif" font-size="16" fill="#ffffff" opacity="0.7">3.5 x 2 in at 300 dpi</text></svg>`;
}

function invoiceHeaderSvg(profile: BrandProfile): string {
  const name = escapeXml(profile.name.trim() || 'Your brand');
  const website = escapeXml(profile.website.trim());
  const email = escapeXml(profile.email.trim());
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="280" viewBox="0 0 1200 280" role="img" aria-label="${name} invoice header"><rect width="1200" height="280" fill="${profile.primaryColor}"/><rect x="60" y="196" width="1080" height="4" fill="#ffffff" opacity="0.6"/><text x="60" y="110" font-family="Arial, sans-serif" font-size="52" font-weight="700" fill="#ffffff">${name}</text><text x="60" y="170" font-family="Arial, sans-serif" font-size="24" fill="#ffffff" opacity="0.92">${escapeXml(profile.tagline.trim())}${website ? ` · ${website}` : ''}${email ? ` · ${email}` : ''}</text><text x="940" y="110" font-family="Arial, sans-serif" font-size="40" font-weight="700" fill="#ffffff">INVOICE</text></svg>`;
}
