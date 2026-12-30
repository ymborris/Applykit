import JSZip from 'jszip';
import {
  canvasToBlob,
  closeImageSource,
  extensionForMime,
  imageHeight,
  imageWidth,
  loadImageFile,
} from '@/lib/image';

export type ListingFormat = 'image/jpeg' | 'image/png' | 'image/webp';
export type ListingFit = 'contain' | 'cover';

export type ListingOptions = {
  width: number;
  height: number;
  format: ListingFormat;
  quality: number;
  fit: ListingFit;
  backgroundColor: string;
};

export type ListingImage = {
  sourceName: string;
  name: string;
  blob: Blob;
  width: number;
  height: number;
};

export function validateListingOptions(options: ListingOptions) {
  if (!Number.isInteger(options.width) || !Number.isInteger(options.height) || options.width < 1 || options.height < 1) {
    throw new Error('Listing dimensions must be positive whole pixels.');
  }
  if (options.width > 4000 || options.height > 4000 || options.width * options.height > 16_000_000) {
    throw new Error('Keep listing dimensions at or below 4,000 pixels and 16 megapixels per image.');
  }
  if (!Number.isFinite(options.quality) || options.quality < 35 || options.quality > 100) {
    throw new Error('Image quality must be between 35 and 100.');
  }
  if (!/^#[0-9a-f]{6}$/i.test(options.backgroundColor)) throw new Error('Background must be a six-digit hex color.');
}

function safeName(name: string, index: number) {
  const base = name.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9._-]/g, '_').replace(/^\.+/, '') || 'image';
  return `${String(index + 1).padStart(2, '0')}-${base}`;
}

function fillBackground(context: CanvasRenderingContext2D, width: number, height: number, color: string) {
  context.fillStyle = color;
  context.fillRect(0, 0, width, height);
}

function drawCover(context: CanvasRenderingContext2D, source: ImageBitmap | HTMLImageElement, width: number, height: number) {
  const sourceWidth = imageWidth(source);
  const sourceHeight = imageHeight(source);
  const scale = Math.max(width / sourceWidth, height / sourceHeight);
  const drawWidth = sourceWidth * scale;
  const drawHeight = sourceHeight * scale;
  context.drawImage(source, (width - drawWidth) / 2, (height - drawHeight) / 2, drawWidth, drawHeight);
}

function drawContain(context: CanvasRenderingContext2D, source: ImageBitmap | HTMLImageElement, width: number, height: number, scale = 1) {
  const sourceWidth = imageWidth(source);
  const sourceHeight = imageHeight(source);
  const ratio = Math.min(width / sourceWidth, height / sourceHeight) * scale;
  const drawWidth = sourceWidth * ratio;
  const drawHeight = sourceHeight * ratio;
  context.drawImage(source, (width - drawWidth) / 2, (height - drawHeight) / 2, drawWidth, drawHeight);
}

function makeCanvas(width: number, height: number) {
  const canvas = window.document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This browser could not create an image canvas.');
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  return { canvas, context };
}

async function encodeListing(source: ImageBitmap | HTMLImageElement, options: ListingOptions): Promise<Blob> {
  const { canvas, context } = makeCanvas(options.width, options.height);
  fillBackground(context, options.width, options.height, options.backgroundColor);
  if (options.fit === 'cover') drawCover(context, source, options.width, options.height);
  else drawContain(context, source, options.width, options.height);
  return canvasToBlob(canvas, options.format, options.quality / 100);
}

/** Resize and encode each selected image to the exact requested listing dimensions. */
export async function createListingImages(files: File[], options: ListingOptions): Promise<ListingImage[]> {
  if (typeof window === 'undefined') throw new Error('Listing image processing is only available in the browser.');
  if (!files.length) throw new Error('Choose at least one product image.');
  if (files.length > 20) throw new Error('Choose up to 20 product images at a time.');
  validateListingOptions(options);
  const results: ListingImage[] = [];
  for (let index = 0; index < files.length; index += 1) {
    const file = files[index];
    if (!file.type.startsWith('image/')) throw new Error(`${file.name} is not an image.`);
    const source = await loadImageFile(file);
    try {
      const blob = await encodeListing(source, options);
      const extension = extensionForMime(blob.type);
      results.push({
        sourceName: file.name,
        name: `${safeName(file.name, index)}.${extension}`,
        blob,
        width: options.width,
        height: options.height,
      });
    } finally {
      closeImageSource(source);
    }
  }
  return results;
}

/** Build a ZIP from already-generated images, preserving their real count. */
export async function createListingPackFromImages(images: ListingImage[], options: ListingOptions): Promise<Blob> {
  if (!images.length) throw new Error('Choose at least one product image.');
  if (images.length > 20) throw new Error('A Seller Studio pack can contain up to 20 images.');
  validateListingOptions(options);
  const zip = new JSZip();
  const folder = zip.folder('images');
  images.forEach((image) => folder?.file(image.name, image.blob));
  zip.file('manifest.json', `${JSON.stringify({
    format: 'ApplyKit listing pack',
    dimensions: { width: options.width, height: options.height },
    fit: options.fit,
    images: images.map((image) => ({ source: image.sourceName, file: `images/${image.name}`, width: image.width, height: image.height, bytes: image.blob.size, type: image.blob.type })),
    licenseNote: 'Only images supplied by the user are included. Confirm usage rights before publishing.',
  }, null, 2)}\n`);
  zip.file('README.txt', [
    'ApplyKit listing pack',
    '',
    'Images were resized locally to the exact dimensions in manifest.json.',
    'Review cropping, color, file size, and usage rights before listing.',
    'No background-removal model, stock media, or AI title generator was used.',
  ].join('\n'));
  return zip.generateAsync({ type: 'blob' });
}

/** Build a ZIP with exact-size images and a reviewable manifest. */
export async function createListingPack(files: File[], options: ListingOptions): Promise<Blob> {
  const images = await createListingImages(files, options);
  return createListingPackFromImages(images, options);
}

export type MockupOptions = {
  width: number;
  height: number;
  format: ListingFormat;
  quality: number;
  productScale: number;
};

/** Composite a user-supplied product image onto a user-owned/licensed scene. */
export async function createMockupScene(background: File, product: File, options: MockupOptions): Promise<Blob> {
  if (typeof window === 'undefined') throw new Error('Mockup scenes are only available in the browser.');
  if (!background.type.startsWith('image/') || !product.type.startsWith('image/')) throw new Error('Choose image files for the scene and product.');
  if (!Number.isInteger(options.width) || !Number.isInteger(options.height) || options.width < 1 || options.height < 1 || options.width > 4000 || options.height > 4000 || options.width * options.height > 16_000_000) {
    throw new Error('Scene dimensions must be positive whole pixels, at or below 4,000 pixels and 16 megapixels.');
  }
  if (!Number.isFinite(options.productScale) || options.productScale < 0.1 || options.productScale > 1) throw new Error('Product scale must be between 10% and 100%.');
  if (!Number.isFinite(options.quality) || options.quality < 35 || options.quality > 100) throw new Error('Image quality must be between 35 and 100.');
  const backgroundSource = await loadImageFile(background);
  let productSource: ImageBitmap | HTMLImageElement | null = null;
  try {
    productSource = await loadImageFile(product);
    const { canvas, context } = makeCanvas(options.width, options.height);
    drawCover(context, backgroundSource, options.width, options.height);
    drawContain(context, productSource, options.width, options.height, options.productScale);
    return await canvasToBlob(canvas, options.format, options.quality / 100);
  } finally {
    if (productSource) closeImageSource(productSource);
    closeImageSource(backgroundSource);
  }
}
