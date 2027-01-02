import {
  canvasToBlob,
  closeImageSource,
  imageHeight,
  imageWidth,
  loadImageFile,
  type ImageSource,
} from '@/lib/image';
import {
  photoSpecCropEnabled,
  photoSpecMaxBytes,
  photoSpecMinBytes,
  photoSpecOutputDimensions,
  photoSpecOutputFormat,
  photoSpecToolPreset,
  type LaunchEnabledPhotoSpec,
} from '@/lib/photo-specs';

export type PhotoCropFraction = { x: number; y: number; width: number; height: number };
export type PhotoPixelCrop = { x: number; y: number; width: number; height: number };

/** Landmarks are source-image pixel coordinates, not normalized coordinates. */
export type PhotoLandmarks = {
  headTop: number;
  chin: number;
  eye: number;
  centerX: number;
};

export type PhotoProcessOptions = {
  automatic?: boolean;
  crop?: PhotoCropFraction;
  output?: { width: number; height: number };
  /** Useful for a reviewed/native detector and for deterministic tests. */
  landmarks?: PhotoLandmarks;
  quality?: number;
};

export type PhotoProcessResult = {
  blob: Blob;
  width: number;
  height: number;
  crop: PhotoCropFraction;
  automatic: boolean;
  headHeightPercent?: number;
  eyeLinePercentFromBottom?: number;
  checks: string[];
  warnings: string[];
};

export type PhotoOutputValues = {
  width: number;
  height: number;
  byteSize: number;
  type: string;
};

export type PhotoOutputValidation = {
  errors: string[];
  warnings: string[];
  checks: string[];
};

/** Objective output checks are separate from subjective/official compliance. */
export function validatePhotoOutput(spec: LaunchEnabledPhotoSpec, output: PhotoOutputValues): PhotoOutputValidation {
  const errors: string[] = [];
  const warnings: string[] = [];
  const checks: string[] = [];
  if (!photoSpecCropEnabled(spec)) {
    // The free tool crops every launch-enabled record; strictness stays with
    // the paid passport pack. Surface the reference status, never a block.
    warnings.push('This category is published as an official-requirements reference. The export below is a browser-local convenience; review the official notes before submitting.');
  }
  try {
    if (photoSpecCropEnabled(spec)) {
      photoSpecOutputDimensions(spec, { width: output.width, height: output.height });
      if (spec.aspectRatio) checks.push(`Aspect ratio ${spec.aspectRatio} is preserved`);
    } else {
      const preset = photoSpecToolPreset(spec);
      if (output.width < 1 || output.height < 1) throw new Error('Output dimensions must be positive whole pixels.');
      const maxWidth = spec.digitalMaxWidthPx ?? Number.MAX_SAFE_INTEGER;
      const maxHeight = spec.digitalMaxHeightPx ?? Number.MAX_SAFE_INTEGER;
      if (output.width > maxWidth || output.height > maxHeight) {
        throw new Error(`The exported ${output.width} × ${output.height} px file is above this category's published ${maxWidth === Number.MAX_SAFE_INTEGER ? 'size range' : `${maxWidth} × ${maxHeight} px`} ceiling.`);
      }
      checks.push(`Dimensions ${output.width} × ${output.height} px match the published preset (${preset.basis})`);
    }
    checks.push(`Dimensions ${output.width} × ${output.height} px are within the verified limits`);
  } catch (caught) {
    errors.push(caught instanceof Error ? caught.message : 'Output dimensions are invalid.');
  }

  try {
    const expectedType = photoSpecOutputFormat(spec);
    if (output.type !== expectedType) errors.push(`Expected ${expectedType}, but the browser returned ${output.type || 'an unknown type'}.`);
    else checks.push(`File format ${expectedType} is accepted`);
  } catch (caught) {
    errors.push(caught instanceof Error ? caught.message : 'Output format is not supported.');
  }

  const validByteSize = Number.isInteger(output.byteSize) && output.byteSize >= 0;
  if (!validByteSize) errors.push('Output file size is invalid.');
  const maxBytes = photoSpecMaxBytes(spec);
  const minBytes = photoSpecMinBytes(spec);
  const byteNote = !photoSpecCropEnabled(spec);
  if (spec.maxFileSize !== undefined && maxBytes === undefined) {
    if (byteNote) warnings.push('No explicit byte ceiling is recorded for this source file-size limit; the tool cannot enforce it.');
    else errors.push('No explicit byte ceiling is recorded for this source file-size limit.');
  }
  if (maxBytes !== undefined && output.byteSize > maxBytes) errors.push(`The exported file is ${output.byteSize} bytes, above the verified ${maxBytes}-byte ceiling.`);
  else if (maxBytes !== undefined && validByteSize) checks.push(`File size ${output.byteSize} bytes is no more than ${maxBytes} bytes`);
  if (spec.minFileSize !== undefined && minBytes === undefined) {
    if (byteNote) warnings.push('No explicit byte minimum is recorded for this source file-size limit; the tool cannot enforce it.');
    else errors.push('No explicit byte minimum is recorded for this source file-size limit.');
  } else if (minBytes !== undefined && output.byteSize < minBytes) errors.push(`The exported file is ${output.byteSize} bytes, below the verified ${minBytes}-byte minimum.`);
  else if (minBytes !== undefined && validByteSize) checks.push(`File size ${output.byteSize} bytes is at least ${minBytes} bytes`);
  if (spec.maxCompressionRatio) warnings.push(`The compression ratio cannot be verified from dimensions and bytes alone; the source guidance is ${spec.maxCompressionRatio}:1 or less.`);
  return { errors, warnings, checks };
}

function validateSourceDimensions(width: number, height: number): void {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    throw new Error('The source image has invalid dimensions.');
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function normalizePhotoCrop(crop: PhotoCropFraction, sourceWidth: number, sourceHeight: number): PhotoCropFraction {
  validateSourceDimensions(sourceWidth, sourceHeight);
  if (![crop.x, crop.y, crop.width, crop.height].every(Number.isFinite)) {
    throw new Error('Crop values must be numbers.');
  }
  if (crop.x < 0 || crop.y < 0 || crop.x >= 1 || crop.y >= 1 || crop.width <= 0 || crop.height <= 0
    || crop.x + crop.width > 1.000001 || crop.y + crop.height > 1.000001) {
    throw new Error('Crop must stay inside the image with a positive width and height.');
  }
  // Round all four edges together so floating-point fractions such as
  // 0.2 + 0.4 cannot unexpectedly expand a crop by an extra pixel.
  const left = clamp(Math.round(crop.x * sourceWidth), 0, sourceWidth - 1);
  const top = clamp(Math.round(crop.y * sourceHeight), 0, sourceHeight - 1);
  const right = clamp(Math.round((crop.x + crop.width) * sourceWidth), left + 1, sourceWidth);
  const bottom = clamp(Math.round((crop.y + crop.height) * sourceHeight), top + 1, sourceHeight);
  return { x: left / sourceWidth, y: top / sourceHeight, width: (right - left) / sourceWidth, height: (bottom - top) / sourceHeight };
}

/** Fit a reviewable rectangle to the output ratio without stretching the photo. */
export function fitPhotoCropToAspect(crop: PhotoCropFraction, sourceWidth: number, sourceHeight: number, aspect: number): PhotoCropFraction {
  validateSourceDimensions(sourceWidth, sourceHeight);
  if (!Number.isFinite(aspect) || aspect <= 0) throw new Error('Output aspect ratio must be positive.');
  const normalized = normalizePhotoCrop(crop, sourceWidth, sourceHeight);
  let width = normalized.width * sourceWidth;
  let height = normalized.height * sourceHeight;
  if (width / height > aspect) width = height * aspect;
  else height = width / aspect;
  width = Math.max(1, width);
  height = Math.max(1, height);
  const scale = Math.min(1, sourceWidth / width, sourceHeight / height);
  width *= scale;
  height *= scale;
  const centerX = (normalized.x + normalized.width / 2) * sourceWidth;
  const centerY = (normalized.y + normalized.height / 2) * sourceHeight;
  const left = clamp(centerX - width / 2, 0, sourceWidth - width);
  const top = clamp(centerY - height / 2, 0, sourceHeight - height);
  return { x: left / sourceWidth, y: top / sourceHeight, width: width / sourceWidth, height: height / sourceHeight };
}

export function centeredPhotoCrop(sourceWidth: number, sourceHeight: number, aspect: number): PhotoCropFraction {
  validateSourceDimensions(sourceWidth, sourceHeight);
  return fitPhotoCropToAspect({ x: 0.1, y: 0.1, width: 0.8, height: 0.8 }, sourceWidth, sourceHeight, aspect);
}

function targetValues(rule: { min: number; max: number }): number[] {
  const middle = (rule.min + rule.max) / 2;
  return Array.from({ length: 9 }, (_, index) => rule.min + (rule.max - rule.min) * index / 8)
    .sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle));
}

/**
 * Solve a crop from reviewed landmarks while respecting both composition rules.
 * If the source lacks enough margin, this deliberately fails instead of painting
 * background or returning a photo with unknown compliance.
 */
export function planAutomaticPhotoCrop(
  sourceWidth: number,
  sourceHeight: number,
  landmarks: PhotoLandmarks,
  spec: LaunchEnabledPhotoSpec,
  requestedOutput?: { width: number; height: number },
): { crop: PhotoCropFraction; output: { width: number; height: number }; headHeightPercent: number; eyeLinePercentFromBottom: number } {
  validateSourceDimensions(sourceWidth, sourceHeight);
  if (!spec.headSizePercent || !spec.eyeLinePercentFromBottom) {
    throw new Error('This category does not have verified head and eye composition rules.');
  }
  const { headTop, chin, eye, centerX } = landmarks;
  if (![headTop, chin, eye, centerX].every(Number.isFinite)
    || headTop < 0 || chin > sourceHeight || headTop >= chin || eye < headTop || eye > chin || centerX < 0 || centerX > sourceWidth) {
    throw new Error('The estimated face landmarks are outside the source image. Use manual crop instead.');
  }
  const output = photoSpecOutputDimensions(spec, requestedOutput);
  const aspect = output.width / output.height;
  const headHeight = chin - headTop;
  const headMiddle = (spec.headSizePercent.min + spec.headSizePercent.max) / 2;
  const eyeMiddle = (spec.eyeLinePercentFromBottom.min + spec.eyeLinePercentFromBottom.max) / 2;
  let best: { score: number; crop: PhotoCropFraction; headHeightPercent: number; eyeLinePercentFromBottom: number } | undefined;

  for (const headPercent of targetValues(spec.headSizePercent)) {
    const cropHeight = headHeight / (headPercent / 100);
    const cropWidth = cropHeight * aspect;
    if (cropWidth > sourceWidth || cropHeight > sourceHeight) continue;
    for (const eyePercent of targetValues(spec.eyeLinePercentFromBottom)) {
      const top = eye - cropHeight * (1 - eyePercent / 100);
      const left = centerX - cropWidth / 2;
      if (left < 0 || top < 0 || left + cropWidth > sourceWidth || top + cropHeight > sourceHeight) continue;
      if (headTop < top || chin > top + cropHeight || eye < top || eye > top + cropHeight) continue;
      const score = Math.abs(headPercent - headMiddle) / Math.max(1, spec.headSizePercent.max - spec.headSizePercent.min)
        + Math.abs(eyePercent - eyeMiddle) / Math.max(1, spec.eyeLinePercentFromBottom.max - spec.eyeLinePercentFromBottom.min);
      if (!best || score < best.score) {
        best = {
          score,
          crop: { x: left / sourceWidth, y: top / sourceHeight, width: cropWidth / sourceWidth, height: cropHeight / sourceHeight },
          headHeightPercent: headHeight / cropHeight * 100,
          eyeLinePercentFromBottom: (top + cropHeight - eye) / cropHeight * 100,
        };
      }
    }
  }
  if (!best) {
    throw new Error('There is not enough room around the estimated head for this composition. Choose a photo with more space or use manual crop.');
  }
  return { crop: best.crop, output, headHeightPercent: best.headHeightPercent, eyeLinePercentFromBottom: best.eyeLinePercentFromBottom };
}

function makeCanvas(width: number, height: number): HTMLCanvasElement {
  if (typeof document === 'undefined') throw new Error('Photo processing is only available in a browser.');
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || width * height > 16_000_000) {
    throw new Error('Output dimensions must be positive whole pixels below 16 megapixels.');
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

/**
 * A dependency-free, conservative skin-region estimate for a front-facing
 * portrait. It is intentionally not represented as face recognition or a
 * compliance check; the UI always leaves manual landmark/crop controls available.
 */
export async function estimatePhotoLandmarks(source: ImageSource): Promise<PhotoLandmarks | null> {
  if (typeof document === 'undefined') return null;
  const sourceWidth = imageWidth(source);
  const sourceHeight = imageHeight(source);
  validateSourceDimensions(sourceWidth, sourceHeight);
  const scale = Math.min(1, 320 / Math.max(sourceWidth, sourceHeight));
  const width = Math.max(1, Math.round(sourceWidth * scale));
  const height = Math.max(1, Math.round(sourceHeight * scale));
  const canvas = makeCanvas(width, height);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return null;
  try {
    context.drawImage(source, 0, 0, width, height);
    const data = context.getImageData(0, 0, width, height).data;
    const mask = new Uint8Array(width * height);
    for (let y = 0; y < Math.floor(height * 0.82); y += 1) {
      for (let x = 0; x < width; x += 1) {
        const offset = (y * width + x) * 4;
        const r = data[offset]; const g = data[offset + 1]; const b = data[offset + 2]; const a = data[offset + 3];
        // Broad enough for different skin tones, while rejecting neutral
        // white/grey backgrounds and most coloured clothing.
        const skin = a > 200 && r >= 28 && g >= 18 && b >= 12
          && r > g + 3 && r > b + 12 && g >= b - 3 && r - g < 125 && g - b < 110;
        if (skin) mask[y * width + x] = 1;
      }
    }
    // Close small gaps around eyes, nose, and hair without using a model.
    const dilated = new Uint8Array(mask.length);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        if (!mask[y * width + x]) continue;
        for (let dy = -1; dy <= 1; dy += 1) {
          for (let dx = -1; dx <= 1; dx += 1) {
            const nx = x + dx; const ny = y + dy;
            if (nx >= 0 && nx < width && ny >= 0 && ny < height) dilated[ny * width + nx] = 1;
          }
        }
      }
    }
    const visited = new Uint8Array(width * height);
    const stack = new Int32Array(width * height);
    let best: { area: number; score: number; minX: number; maxX: number; minY: number; maxY: number } | undefined;
    for (let start = 0; start < mask.length; start += 1) {
      if (!dilated[start] || visited[start]) continue;
      let top = 0; stack[top++] = start; visited[start] = 1;
      let area = 0; let minX = width; let maxX = 0; let minY = height; let maxY = 0; let sumX = 0; let sumY = 0;
      while (top > 0) {
        const index = stack[--top]; const x = index % width; const y = Math.floor(index / width);
        area += 1; sumX += x; sumY += y;
        minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
        for (let dy = -1; dy <= 1; dy += 1) {
          for (let dx = -1; dx <= 1; dx += 1) {
            const nx = x + dx; const ny = y + dy;
            if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
            const next = ny * width + nx;
            if (dilated[next] && !visited[next]) { visited[next] = 1; stack[top++] = next; }
          }
        }
      }
      const centerX = sumX / area; const centerY = sumY / area;
      const componentWidth = maxX - minX + 1; const componentHeight = maxY - minY + 1;
      if (area < Math.max(25, width * height * 0.002) || componentWidth < 7 || componentHeight < 9
        || componentWidth / componentHeight < 0.3 || componentWidth / componentHeight > 2.2
        || centerX < width * 0.15 || centerX > width * 0.85 || centerY > height * 0.8) continue;
      const score = area * (1 - Math.abs(centerX / width - 0.5)) * (centerY < height * 0.65 ? 1 : 0.35);
      if (!best || score > best.score) best = { area, score, minX, maxX, minY, maxY };
    }
    if (!best) return null;
    const skinHeight = Math.max(1, best.maxY - best.minY + 1);
    const headTop = Math.max(0, best.minY - skinHeight * 0.18);
    const chin = Math.min(height - 1, best.maxY + skinHeight * 0.03);
    const eye = best.minY + skinHeight * 0.35;
    if (headTop >= eye || eye >= chin) return null;
    const scaleX = sourceWidth / width; const scaleY = sourceHeight / height;
    return {
      headTop: headTop * scaleY,
      chin: chin * scaleY,
      eye: eye * scaleY,
      centerX: (best.minX + best.maxX) / 2 * scaleX,
    };
  } catch {
    return null;
  }
}

/** Resolve the export size for the free tool: strict ranges when verified, the published preset otherwise. */
function resolveToolOutputDimensions(
  spec: LaunchEnabledPhotoSpec,
  requested?: { width: number; height: number },
): { width: number; height: number } {
  if (photoSpecCropEnabled(spec)) return photoSpecOutputDimensions(spec, requested);
  const preset = photoSpecToolPreset(spec);
  const width = requested?.width ?? preset.width;
  const height = requested?.height ?? preset.height;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || width * height > 16_000_000) {
    throw new Error('Output dimensions must be positive whole pixels below 16 megapixels.');
  }
  const maxWidth = spec.digitalMaxWidthPx ?? Number.MAX_SAFE_INTEGER;
  const maxHeight = spec.digitalMaxHeightPx ?? Number.MAX_SAFE_INTEGER;
  if (width > maxWidth || height > maxHeight) {
    throw new Error(`Choose dimensions from ${preset.width} × ${preset.height} up to ${maxWidth === Number.MAX_SAFE_INTEGER ? '16 megapixels' : `${maxWidth} × ${maxHeight}`} for this category.`);
  }
  return { width, height };
}

/** Process one photo entirely in the browser; every launch-enabled record is croppable. */
export async function processPhotoForSpec(file: Blob, spec: LaunchEnabledPhotoSpec, options: PhotoProcessOptions = {}): Promise<PhotoProcessResult> {
  if (!spec.launchEnabled) throw new Error('This photo record is not published.');
  const source = await loadImageFile(file);
  try {
    const sourceWidth = imageWidth(source); const sourceHeight = imageHeight(source);
    validateSourceDimensions(sourceWidth, sourceHeight);
    const output = resolveToolOutputDimensions(spec, options.output);
    const aspect = output.width / output.height;
    let crop: PhotoCropFraction;
    let automatic = false;
    let landmarks: PhotoLandmarks | null | undefined = options.landmarks;
    if (options.automatic) {
      automatic = true;
      if (!spec.headSizePercent || !spec.eyeLinePercentFromBottom) {
        // No verified composition rules on this record: fill the preset frame
        // instead of guessing head positions from them.
        crop = centeredPhotoCrop(sourceWidth, sourceHeight, aspect);
      } else {
        landmarks ??= await estimatePhotoLandmarks(source);
        if (!landmarks) throw new Error('I could not estimate the head position reliably. Use manual crop and adjust the rectangle yourself.');
        const plan = planAutomaticPhotoCrop(sourceWidth, sourceHeight, landmarks, spec, options.output);
        crop = fitPhotoCropToAspect(plan.crop, sourceWidth, sourceHeight, aspect);
      }
    } else {
      crop = fitPhotoCropToAspect(options.crop ?? centeredPhotoCrop(sourceWidth, sourceHeight, aspect), sourceWidth, sourceHeight, aspect);
    }
    const pixels: PhotoPixelCrop = {
      x: crop.x * sourceWidth, y: crop.y * sourceHeight,
      width: crop.width * sourceWidth, height: crop.height * sourceHeight,
    };
    const canvas = makeCanvas(output.width, output.height);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('This browser could not create an image canvas.');
    context.imageSmoothingEnabled = true; context.imageSmoothingQuality = 'high';
    context.drawImage(source, pixels.x, pixels.y, pixels.width, pixels.height, 0, 0, output.width, output.height);
    let format: 'image/jpeg' | 'image/png';
    try {
      format = photoSpecOutputFormat(spec);
    } catch {
      // Records without published digital formats (print-only pages) export as JPEG.
      format = 'image/jpeg';
    }
    const requestedQuality = options.quality ?? 0.9;
    if (!Number.isFinite(requestedQuality) || requestedQuality < 0.35 || requestedQuality > 1) throw new Error('Image quality must be between 35% and 100%.');
    const qualities = format === 'image/jpeg'
      ? [requestedQuality, 0.85, 0.78, 0.7, 0.6, 0.5, 0.4, 0.35].filter((value, index, all) => value <= requestedQuality && all.indexOf(value) === index)
      : [requestedQuality];
    const maxBytes = photoSpecMaxBytes(spec);
    let blob: Blob | undefined;
    for (const quality of qualities) {
      blob = await canvasToBlob(canvas, format, quality);
      if (maxBytes === undefined || blob.size <= maxBytes) break;
    }
    if (!blob) throw new Error('The browser could not encode this image.');
    const validation = validatePhotoOutput(spec, {
      width: output.width, height: output.height, byteSize: blob.size, type: blob.type,
    });
    if (validation.errors.length) {
      throw new Error(`${validation.errors.join(' ')} Adjust the crop/size or use the official upload tool.`);
    }
    const warnings = [...validation.warnings];
    if (sourceWidth < output.width || sourceHeight < output.height) {
      warnings.push('The source is smaller than the requested output; enlarging it does not add detail.');
    }
    let headHeightPercent: number | undefined;
    let eyeLinePercentFromBottom: number | undefined;
    if (landmarks) {
      headHeightPercent = (landmarks.chin - landmarks.headTop) / pixels.height * 100;
      eyeLinePercentFromBottom = (pixels.y + pixels.height - landmarks.eye) / pixels.height * 100;
      if (spec.headSizePercent && (headHeightPercent < spec.headSizePercent.min || headHeightPercent > spec.headSizePercent.max)) {
        warnings.push('The estimated head height is outside the verified range; adjust the crop manually and review it.');
      }
      if (spec.eyeLinePercentFromBottom && (eyeLinePercentFromBottom < spec.eyeLinePercentFromBottom.min || eyeLinePercentFromBottom > spec.eyeLinePercentFromBottom.max)) {
        warnings.push('The estimated eye line is outside the verified range; adjust the crop manually and review it.');
      }
    }
    return { blob, width: output.width, height: output.height, crop, automatic, headHeightPercent, eyeLinePercentFromBottom, checks: validation.checks, warnings };
  } finally {
    closeImageSource(source);
  }
}
