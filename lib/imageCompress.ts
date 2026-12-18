'use client';

// Client-side image compression before upload. Solves three problems at once
// for large batches:
//   1. Memory: iOS Safari holds every File in memory. Compressing 5MB → 500KB
//      lets us buffer many more photos without OOM'ing the tab.
//   2. Upload speed: 10× smaller = 10× faster to Supabase Storage over LTE.
//   3. AI latency: the categorize endpoint base64-encodes the whole image;
//      smaller payload = shorter API call to Claude vision, less RAM on Vercel.
//
// A receipt is fully legible for AI extraction at 1600px on its longest side
// with quality 0.82. Anything higher is wasted bandwidth. Non-images (PDFs,
// unknown types) pass through unchanged. On any failure we return the
// original file — never lose an upload just because compression tripped.

const MAX_DIMENSION = 1600;
const JPEG_QUALITY = 0.82;
const MIN_SIZE_TO_COMPRESS = 400 * 1024; // 400KB — smaller than this, don't bother

export interface CompressionResult {
  file: File;
  originalSize: number;
  finalSize: number;
  skipped: boolean;
  reason?: string;
}

/**
 * Compress an image File to a smaller JPEG. Returns the same File unchanged if
 * it's not an image, already small enough, or compression fails.
 */
export async function compressImage(file: File): Promise<CompressionResult> {
  const originalSize = file.size;

  // PDFs and non-image types → skip.
  if (!file.type.startsWith('image/')) {
    return { file, originalSize, finalSize: originalSize, skipped: true, reason: 'not-image' };
  }
  // Already small enough — don't waste CPU decoding just to re-encode bigger.
  if (originalSize <= MIN_SIZE_TO_COMPRESS) {
    return { file, originalSize, finalSize: originalSize, skipped: true, reason: 'already-small' };
  }
  // GIFs would lose animation; leave them.
  if (file.type === 'image/gif') {
    return { file, originalSize, finalSize: originalSize, skipped: true, reason: 'animated' };
  }

  try {
    // createImageBitmap is dramatically faster than <img> + canvas.drawImage on
    // iOS Safari — decodes in a worker thread and gives us a GPU-uploadable
    // bitmap. Falls back to <img> for browsers that don't support it.
    const bitmap = await decodeImage(file);
    const { width, height } = fitWithin(bitmap.width, bitmap.height, MAX_DIMENSION);

    // If the image is already at or below MAX_DIMENSION we still re-encode
    // because HEIC → JPEG from iOS is usually lightly-compressed → 82% JPEG
    // saves meaningfully. But skip if the win would be trivial.
    const skipResize = width === bitmap.width && height === bitmap.height && originalSize < 800 * 1024;
    if (skipResize) {
      if ('close' in bitmap && typeof bitmap.close === 'function') bitmap.close();
      return { file, originalSize, finalSize: originalSize, skipped: true, reason: 'already-small' };
    }

    const canvas = 'OffscreenCanvas' in globalThis
      ? new OffscreenCanvas(width, height)
      : Object.assign(document.createElement('canvas'), { width, height });

    const ctx = (canvas as HTMLCanvasElement | OffscreenCanvas).getContext('2d') as
      | CanvasRenderingContext2D
      | OffscreenCanvasRenderingContext2D
      | null;
    if (!ctx) throw new Error('2D context unavailable');
    ctx.drawImage(bitmap as CanvasImageSource, 0, 0, width, height);
    if ('close' in bitmap && typeof bitmap.close === 'function') bitmap.close();

    const blob = await canvasToBlob(canvas, 'image/jpeg', JPEG_QUALITY);
    if (!blob) throw new Error('canvas encode returned null');

    // If compression made the file BIGGER (rare — e.g. already-optimized JPEGs),
    // stick with the original.
    if (blob.size >= originalSize) {
      return { file, originalSize, finalSize: originalSize, skipped: true, reason: 'no-gain' };
    }

    const compressedName = file.name.replace(/\.[^.]+$/, '') + '.jpg';
    const compressedFile = new File([blob], compressedName, {
      type: 'image/jpeg',
      lastModified: file.lastModified,
    });
    return { file: compressedFile, originalSize, finalSize: blob.size, skipped: false };
  } catch (err) {
    // Compression is a nice-to-have — never fail the upload over it.
    console.warn('[compress] failed for', file.name, err);
    return { file, originalSize, finalSize: originalSize, skipped: true, reason: 'error' };
  }
}

// ─── Helpers ───────────────────────────────────────────────────────────────

async function decodeImage(file: File): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(file);
    } catch {
      // fall through to <img> fallback
    }
  }
  return await new Promise<HTMLImageElement>((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('image decode failed')); };
    img.src = url;
  });
}

function fitWithin(w: number, h: number, max: number): { width: number; height: number } {
  if (w <= max && h <= max) return { width: w, height: h };
  const scale = max / Math.max(w, h);
  return { width: Math.round(w * scale), height: Math.round(h * scale) };
}

function canvasToBlob(
  canvas: HTMLCanvasElement | OffscreenCanvas,
  type: string,
  quality: number,
): Promise<Blob | null> {
  if ('convertToBlob' in canvas) {
    return (canvas as OffscreenCanvas).convertToBlob({ type, quality });
  }
  return new Promise<Blob | null>((resolve) => {
    (canvas as HTMLCanvasElement).toBlob((b) => resolve(b), type, quality);
  });
}
