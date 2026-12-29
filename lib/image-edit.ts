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

export function normalizeImageRotation(angle: number): number {
  if (!Number.isFinite(angle)) throw new Error('Rotation must be a finite number of degrees.');
  return ((angle % 360) + 360) % 360;
}

export function rotatedImageDimensions(width: number, height: number, angle: number): { width: number; height: number } {
  const rotation = normalizeImageRotation(angle);
  if (rotation === 0 || rotation === 180) return { width, height };
  if (rotation === 90 || rotation === 270) return { width: height, height: width };
  const radians = rotation * Math.PI / 180;
  const cosine = Math.abs(Math.cos(radians));
  const sine = Math.abs(Math.sin(radians));
  return {
    width: Math.max(1, Math.ceil(width * cosine + height * sine)),
    height: Math.max(1, Math.ceil(width * sine + height * cosine)),
  };
}

export async function rotateImage(file: Blob, angle: number, format: ImageFormat = 'image/png', quality = 0.92): Promise<ImageEditResult> {
  validateFormat(format); validateQuality(quality);
  const rotation = normalizeImageRotation(angle);
  const source = await loadImageFile(file);
  try {
    const sourceWidth = imageWidth(source);
    const sourceHeight = imageHeight(source);
    const dimensions = rotatedImageDimensions(sourceWidth, sourceHeight, rotation);
    const { canvas, context } = makeCanvas(dimensions.width, dimensions.height);
    context.translate(canvas.width / 2, canvas.height / 2);
    context.rotate(rotation * Math.PI / 180);
    context.drawImage(source, -sourceWidth / 2, -sourceHeight / 2);
    return { blob: await canvasToBlob(canvas, format, quality), width: canvas.width, height: canvas.height };
  } finally { closeImageSource(source); }
}

function hexColor(value: string): [number, number, number] {
  const match = value.match(/^#([0-9a-f]{6})$/i);
  if (!match) throw new Error('Background color must be a six-digit hex color such as #ffffff.');
  const number = Number.parseInt(match[1], 16);
  return [(number >> 16) & 255, (number >> 8) & 255, number & 255];
}

/** Trim a uniform border using a reviewable, deterministic pixel heuristic. */
export async function autoCropImage(file: Blob, format: ImageFormat = 'image/png', quality = 0.92, threshold = 24): Promise<ImageEditResult> {
  if (typeof window === 'undefined') throw new Error('Auto-crop is only available in a browser.');
  if (!Number.isFinite(threshold) || threshold < 0 || threshold > 255) throw new Error('Auto-crop tolerance must be between 0 and 255.');
  const source = await loadImageFile(file);
  try {
    const sourceWidth = imageWidth(source);
    const sourceHeight = imageHeight(source);
    const scale = Math.min(1, 1200 / Math.max(sourceWidth, sourceHeight));
    const width = Math.max(1, Math.round(sourceWidth * scale));
    const height = Math.max(1, Math.round(sourceHeight * scale));
    const { canvas, context } = makeCanvas(width, height);
    context.drawImage(source, 0, 0, width, height);
    const pixels = context.getImageData(0, 0, width, height).data;
    const corner = (x: number, y: number): number[] => {
      const offset = (y * width + x) * 4;
      return [pixels[offset], pixels[offset + 1], pixels[offset + 2], pixels[offset + 3]];
    };
    const corners = [corner(0, 0), corner(width - 1, 0), corner(0, height - 1), corner(width - 1, height - 1)];
    const background = [0, 1, 2, 3].map((channel) => corners.reduce((total, color) => total + color[channel], 0) / corners.length);
    let x0 = width; let y0 = height; let x1 = -1; let y1 = -1;
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const offset = (y * width + x) * 4;
        const distance = Math.sqrt([0, 1, 2].reduce((total, channel) => total + (pixels[offset + channel] - background[channel]) ** 2, 0));
        if (pixels[offset + 3] < 245 || distance > threshold) {
          x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
        }
      }
    }
    if (x1 < x0 || y1 < y0) return cropImage(file, { x: 0, y: 0, width: 1, height: 1 }, format, quality);
    const padding = 2;
    const left = Math.max(0, x0 - padding) / width;
    const top = Math.max(0, y0 - padding) / height;
    const right = Math.min(width, x1 + padding + 1) / width;
    const bottom = Math.min(height, y1 + padding + 1) / height;
    return cropImage(file, { x: left, y: top, width: right - left, height: bottom - top }, format, quality);
  } finally { closeImageSource(source); }
}

/** Make a user-selected solid background transparent without an AI model. */
export async function removeSolidBackground(file: Blob, color = '#ffffff', tolerance = 32): Promise<ImageEditResult> {
  if (typeof window === 'undefined') throw new Error('Background removal is only available in a browser.');
  const target = hexColor(color);
  if (!Number.isFinite(tolerance) || tolerance < 0 || tolerance > 255) throw new Error('Color tolerance must be between 0 and 255.');
  const source = await loadImageFile(file);
  try {
    const width = imageWidth(source); const height = imageHeight(source);
    const { canvas, context } = makeCanvas(width, height);
    context.drawImage(source, 0, 0, width, height);
    const image = context.getImageData(0, 0, width, height);
    for (let offset = 0; offset < image.data.length; offset += 4) {
      if (!image.data[offset + 3]) continue;
      const distance = Math.sqrt([0, 1, 2].reduce((total, channel) => total + (image.data[offset + channel] - target[channel]) ** 2, 0));
      if (distance <= tolerance) image.data[offset + 3] = 0;
    }
    context.putImageData(image, 0, 0);
    return { blob: await canvasToBlob(canvas, 'image/png'), width, height };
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
        const dimensions = rotatedImageDimensions(sourceWidth, sourceHeight, rotation);
        width = dimensions.width;
        height = dimensions.height;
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
