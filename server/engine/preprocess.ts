import { PNG } from 'pngjs';
import type { DecodedImage } from './imageDecoder';
import { ImageDecodeError } from './imageDecoder';

export const TARGET_SIZE = 224 as const;
const NEUTRAL_BG = 240;

export interface PreprocessedImage {
  width: typeof TARGET_SIZE;
  height: typeof TARGET_SIZE;
  rgba: Uint8Array;
  luminance: Float32Array;
  pngBase64: string;
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

function readOpaqueCompositedPixel(
  rgba: Uint8Array,
  offset: number,
): [number, number, number] {
  const r = rgba[offset];
  const g = rgba[offset + 1];
  const b = rgba[offset + 2];
  const a = rgba[offset + 3];

  if (a === 255) {
    return [r, g, b];
  }
  const alpha = a / 255;
  const invAlpha = 1 - alpha;
  return [
    r * alpha + NEUTRAL_BG * invAlpha,
    g * alpha + NEUTRAL_BG * invAlpha,
    b * alpha + NEUTRAL_BG * invAlpha,
  ];
}

/**
 * Deterministically center-square crops and bilinearly resamples any decoded image
 * into a 224x224 opaque RGBA tensor, Rec.709 luminance plane, and aligned PNG data URI.
 */
export function preprocessTo224(image: DecodedImage): PreprocessedImage {
  const { width, height, rgba } = image;
  if (width <= 0 || height <= 0 || rgba.length !== width * height * 4) {
    throw new ImageDecodeError(
      'INVALID_DIMENSIONS',
      `Cannot preprocess invalid image dimensions ${width}x${height}.`,
    );
  }

  const cropSize = Math.min(width, height);
  const offsetX = Math.floor((width - cropSize) / 2);
  const offsetY = Math.floor((height - cropSize) / 2);
  const scale = cropSize / TARGET_SIZE;

  const outRgba = new Uint8Array(TARGET_SIZE * TARGET_SIZE * 4);
  const luminance = new Float32Array(TARGET_SIZE * TARGET_SIZE);

  for (let y = 0; y < TARGET_SIZE; y++) {
    const srcY = clamp(offsetY + (y + 0.5) * scale - 0.5, 0, height - 1);
    const y0 = Math.floor(srcY);
    const y1 = Math.min(y0 + 1, height - 1);
    const fy = srcY - y0;
    const invFy = 1 - fy;

    for (let x = 0; x < TARGET_SIZE; x++) {
      const srcX = clamp(offsetX + (x + 0.5) * scale - 0.5, 0, width - 1);
      const x0 = Math.floor(srcX);
      const x1 = Math.min(x0 + 1, width - 1);
      const fx = srcX - x0;
      const invFx = 1 - fx;

      const w00 = invFx * invFy;
      const w10 = fx * invFy;
      const w01 = invFx * fy;
      const w11 = fx * fy;

      const idx00 = (y0 * width + x0) * 4;
      const idx10 = (y0 * width + x1) * 4;
      const idx01 = (y1 * width + x0) * 4;
      const idx11 = (y1 * width + x1) * 4;

      const [r00, g00, b00] = readOpaqueCompositedPixel(rgba, idx00);
      const [r10, g10, b10] = readOpaqueCompositedPixel(rgba, idx10);
      const [r01, g01, b01] = readOpaqueCompositedPixel(rgba, idx01);
      const [r11, g11, b11] = readOpaqueCompositedPixel(rgba, idx11);

      const r = clamp(Math.round(r00 * w00 + r10 * w10 + r01 * w01 + r11 * w11), 0, 255);
      const g = clamp(Math.round(g00 * w00 + g10 * w10 + g01 * w01 + g11 * w11), 0, 255);
      const b = clamp(Math.round(b00 * w00 + b10 * w10 + b01 * w01 + b11 * w11), 0, 255);

      const pixelIdx = y * TARGET_SIZE + x;
      const outIdx = pixelIdx * 4;
      outRgba[outIdx] = r;
      outRgba[outIdx + 1] = g;
      outRgba[outIdx + 2] = b;
      outRgba[outIdx + 3] = 255;

      luminance[pixelIdx] = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    }
  }

  const outPng = new PNG({ width: TARGET_SIZE, height: TARGET_SIZE });
  outPng.data.set(outRgba);
  const pngBuffer = PNG.sync.write(outPng);
  const pngBase64 = `data:image/png;base64,${pngBuffer.toString('base64')}`;

  return {
    width: TARGET_SIZE,
    height: TARGET_SIZE,
    rgba: outRgba,
    luminance,
    pngBase64,
  };
}
