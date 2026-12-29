import JSZip from 'jszip';
import {
  canvasToBlob,
  closeImageSource,
  extensionForMime,
  imageHeight,
  imageWidth,
  loadImageFile,
} from '@/lib/image';

export type CropFraction = { x: number; y: number; width: number; height: number };
export type ImageFormat = 'image/jpeg' | 'image/png' | 'image/webp';

export type ImageEditResult = { blob: Blob; width: number; height: number };

function makeCanvas(width: number, height: number) {
  if (typeof window === 'undefined') throw new Error('Image editing is only available in a browser.');
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || width > 10000 || height > 10000 || width * height > 16_000_000) {
    throw new Error('Image dimensions must be positive whole pixels, at or below 10,000 pixels and 16 megapixels.');
  }
  const canvas = window.document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This browser could not create an image canvas.');
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  return { canvas, context };
}

function validateFormat(format: ImageFormat) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(format)) throw new Error('Choose JPG, PNG, or WebP output.');
}

function validateQuality(quality: number) {
  if (!Number.isFinite(quality) || quality < 0.35 || quality > 1) throw new Error('Image quality must be between 35% and 100%.');
}

export function normalizeCrop(crop: CropFraction, sourceWidth: number, sourceHeight: number): { x: number; y: number; width: number; height: number } {
  if (![crop.x, crop.y, crop.width, crop.height].every(Number.isFinite)) throw new Error('Crop values must be numbers.');
  if (crop.x < 0 || crop.y < 0 || crop.x >= 1 || crop.y >= 1
    || crop.width <= 0 || crop.height <= 0
    || crop.x + crop.width > 1.000001 || crop.y + crop.height > 1.000001) {
    throw new Error('Crop must stay inside the image with a positive width and height.');
  }
  if (!Number.isInteger(sourceWidth) || !Number.isInteger(sourceHeight) || sourceWidth < 1 || sourceHeight < 1) {
    throw new Error('The source image has invalid dimensions.');
  }
  const x = Math.min(sourceWidth - 1, Math.floor(crop.x * sourceWidth));
  const y = Math.min(sourceHeight - 1, Math.floor(crop.y * sourceHeight));
  return {
    x,
    y,
    width: Math.max(1, Math.min(sourceWidth - x, Math.round(crop.width * sourceWidth))),
    height: Math.max(1, Math.min(sourceHeight - y, Math.round(crop.height * sourceHeight))),
  };
}

export async function cropImage(file: Blob, crop: CropFraction, format: ImageFormat = 'image/png', quality = 0.92): Promise<ImageEditResult> {
  validateFormat(format); validateQuality(quality);
  const source = await loadImageFile(file);
  try {
    const pixels = normalizeCrop(crop, imageWidth(source), imageHeight(source));
    const { canvas, context } = makeCanvas(pixels.width, pixels.height);
    context.drawImage(source, pixels.x, pixels.y, pixels.width, pixels.height, 0, 0, pixels.width, pixels.height);
    return { blob: await canvasToBlob(canvas, format, quality), width: pixels.width, height: pixels.height };
  } finally { closeImageSource(source); }
}

export function normalizeImageRotation(angle: number): 0 | 90 | 180 | 270 {
  if (!Number.isFinite(angle) || angle % 90 !== 0) throw new Error('Rotation must be a multiple of 90 degrees.');
  return ((angle % 360) + 360) % 360 as 0 | 90 | 180 | 270;
}

export async function rotateImage(file: Blob, angle: number, format: ImageFormat = 'image/png', quality = 0.92): Promise<ImageEditResult> {
  validateFormat(format); validateQuality(quality);
  const rotation = normalizeImageRotation(angle);
  const source = await loadImageFile(file);
  try {
    const sourceWidth = imageWidth(source);
    const sourceHeight = imageHeight(source);
    const swaps = rotation === 90 || rotation === 270;
    const { canvas, context } = makeCanvas(swaps ? sourceHeight : sourceWidth, swaps ? sourceWidth : sourceHeight);
    context.translate(canvas.width / 2, canvas.height / 2);
    context.rotate(rotation * Math.PI / 180);
    context.drawImage(source, -sourceWidth / 2, -sourceHeight / 2);
    return { blob: await canvasToBlob(canvas, format, quality), width: canvas.width, height: canvas.height };
  } finally { closeImageSource(source); }
}

export type BatchImageOptions = {
  action: 'resize' | 'crop' | 'convert' | 'rotate';
  crop?: CropFraction;
  width?: number;
  height?: number;
  maintainAspect?: boolean;
  format?: ImageFormat;
  quality?: number;
  angle?: number;
};

function safeName(name: string, index: number) {
  const base = name.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9._-]/g, '_').replace(/^\.+/, '') || 'image';
  return `${String(index + 1).padStart(2, '0')}-${base}`;
}

/** Resize, crop, convert, or rotate a batch and package only the processed outputs. */
export async function createImageBatchZip(files: File[], options: BatchImageOptions): Promise<Blob> {
  if (!files.length) throw new Error('Choose at least one image.');
  if (files.length > 20) throw new Error('Choose up to 20 images at a time.');
  const format = options.format ?? (options.action === 'rotate' ? 'image/png' : 'image/jpeg');
  const quality = options.quality ?? 0.85;
  validateFormat(format); validateQuality(quality);
  const rotation = options.action === 'rotate' ? normalizeImageRotation(options.angle ?? 90) : 0;
  if (options.action === 'resize') {
    if (!Number.isInteger(options.width) || !Number.isInteger(options.height) || (options.width ?? 0) < 1 || (options.height ?? 0) < 1) {
      throw new Error('Enter valid batch width and height values.');
    }
  }
  const zip = new JSZip();
  for (let index = 0; index < files.length; index += 1) {
    const file = files[index];
    if (!file.type.startsWith('image/')) throw new Error(`${file.name} is not an image.`);
    if (file.size > 25 * 1024 * 1024) throw new Error(`${file.name} is larger than 25 MB.`);
    const source = await loadImageFile(file);
    try {
      const sourceWidth = imageWidth(source);
      const sourceHeight = imageHeight(source);
      let width = sourceWidth;
      let height = sourceHeight;
      let cropPixels: ReturnType<typeof normalizeCrop> | null = null;
      if (options.action === 'crop') {
        if (!options.crop) throw new Error('A crop rectangle is required for batch crop.');
        cropPixels = normalizeCrop(options.crop, sourceWidth, sourceHeight);
        width = cropPixels.width;
        height = cropPixels.height;
      }
      if (options.action === 'resize') {
        width = options.width!;
        height = options.height!;
        if (options.maintainAspect !== false) height = Math.max(1, Math.round(width * sourceHeight / sourceWidth));
      }
      if (options.action === 'rotate') {
        const swaps = rotation === 90 || rotation === 270;
        width = swaps ? sourceHeight : sourceWidth;
        height = swaps ? sourceWidth : sourceHeight;
      }
      const { canvas, context } = makeCanvas(width, height);
      if (options.action === 'rotate') {
        context.translate(width / 2, height / 2);
        context.rotate(rotation * Math.PI / 180);
        context.drawImage(source, -sourceWidth / 2, -sourceHeight / 2);
      } else if (cropPixels) {
        context.drawImage(source, cropPixels.x, cropPixels.y, cropPixels.width, cropPixels.height, 0, 0, width, height);
      } else {
        context.drawImage(source, 0, 0, width, height);
      }
      const blob = await canvasToBlob(canvas, format, quality);
      zip.file(`${safeName(file.name, index)}.${extensionForMime(blob.type)}`, blob);
    } finally { closeImageSource(source); }
  }
  zip.file('README.txt', [
    'ApplyKit image batch',
    '',
    'Images were processed locally in your browser.',
    'Review dimensions, quality, and usage rights before publishing.',
  ].join('\n'));
  return zip.generateAsync({ type: 'blob' });
}
