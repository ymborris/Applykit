import JSZip from 'jszip';
import { closeImageSource, imageHeight, imageWidth, loadImageFile } from '@/lib/image';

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
  const zip = new JSZip();
  const safeName = logo?.name.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/^\.+/, '') || 'logo';
  const assets = {
    logo: logo ? `logo/${safeName}` : 'logo/brand-mark.svg',
    brandMark: 'logo/brand-mark.svg',
    favicon: 'favicon/favicon.ico',
    faviconPng: 'favicon/favicon.png',
    faviconSvg: 'favicon/favicon.svg',
    colors: 'colors.json',
    css: 'brand.css',
  };
  zip.file('brand.json', `${JSON.stringify({ ...cleanProfile, assets }, null, 2)}\n`);
  zip.file('brand.css', brandToCss(cleanProfile));
  zip.file('colors.json', `${JSON.stringify({ primary: cleanProfile.primaryColor, secondary: cleanProfile.secondaryColor }, null, 2)}\n`);
  zip.file('logo/brand-mark.svg', brandMarkSvg(cleanProfile));
  zip.file('favicon.ico', favicon.ico);
  zip.file('favicon.png', favicon.png);
  zip.file('favicon.svg', favicon.svg);
  zip.file('favicon/favicon.ico', favicon.ico);
  zip.file('favicon/favicon.png', favicon.png);
  zip.file('favicon/favicon.svg', favicon.svg);
  if (logo) zip.file(`logo/${safeName}`, logo.blob);
  zip.file('README.txt', [
    'ApplyKit Brand Kit',
    '',
    'Contents: original logo (when supplied), editable SVG brand mark, PNG and ICO favicons, SVG favicon, color tokens, CSS, and brand metadata.',
    'The SVG mark is a generated starting asset. Replace it with your preferred final artwork if needed.',
    'Review colors, contact details, favicon rendering, and logo usage rights before publishing.',
    'All assets were packaged locally; no stock imagery or AI-generated listing content is included.',
  ].join('\n'));
  return zip.generateAsync({ type: 'blob' });
}
