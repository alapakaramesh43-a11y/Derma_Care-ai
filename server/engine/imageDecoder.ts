import { PNG } from 'pngjs';
import jpeg from 'jpeg-js';

export type ImageDecodeErrorCode =
  | 'EMPTY_BUFFER'
  | 'UNSUPPORTED_FORMAT'
  | 'CORRUPT_IMAGE'
  | 'INVALID_DIMENSIONS';

export class ImageDecodeError extends Error {
  readonly code: ImageDecodeErrorCode;

  constructor(code: ImageDecodeErrorCode, message: string) {
    super(message);
    this.name = 'ImageDecodeError';
    this.code = code;
  }
}

export interface DecodedImage {
  width: number;
  height: number;
  rgba: Uint8Array;
  format: 'png' | 'jpeg';
}

const MIN_DIMENSION = 16;
const MAX_DIMENSION = 8192;
const MAX_PIXEL_COUNT = 25_000_000;

function isPngMagic(buffer: Buffer): boolean {
  return (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  );
}

function isJpegMagic(buffer: Buffer): boolean {
  return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
}

function isWebpMagic(buffer: Buffer): boolean {
  return (
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50
  );
}

function validateDimensions(width: number, height: number): void {
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < MIN_DIMENSION ||
    height < MIN_DIMENSION ||
    width > MAX_DIMENSION ||
    height > MAX_DIMENSION ||
    width * height > MAX_PIXEL_COUNT
  ) {
    throw new ImageDecodeError(
      'INVALID_DIMENSIONS',
      `Image dimensions ${width}x${height} are outside allowed bounds (${MIN_DIMENSION}-${MAX_DIMENSION}px, max ${MAX_PIXEL_COUNT} pixels).`,
    );
  }
}

function toExactUint8Array(data: Uint8Array | Buffer, width: number, height: number): Uint8Array {
  const expectedLength = width * height * 4;
  if (data.length !== expectedLength) {
    throw new ImageDecodeError(
      'CORRUPT_IMAGE',
      `Decoded pixel buffer length (${data.length}) does not match RGBA dimensions ${width}x${height} (${expectedLength}).`,
    );
  }
  return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
}

/**
 * Decodes an uploaded PNG or JPEG buffer into raw RGBA pixels purely in JavaScript.
 * Rejects empty, corrupt, oversized, or unsupported (e.g., raw WebP) buffers with ImageDecodeError.
 */
export function decodeImageBuffer(buffer: Buffer): DecodedImage {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new ImageDecodeError('EMPTY_BUFFER', 'Image buffer is empty or missing.');
  }

  if (buffer.length < 12) {
    throw new ImageDecodeError(
      'CORRUPT_IMAGE',
      'Image buffer is too short (< 12 bytes) to contain a valid image header.',
    );
  }

  if (isWebpMagic(buffer)) {
    throw new ImageDecodeError(
      'UNSUPPORTED_FORMAT',
      'WebP container detected: server decodes PNG/JPEG buffers; client must convert WebP to PNG/JPEG via canvas prior to upload.',
    );
  }

  if (isPngMagic(buffer)) {
    if (
      buffer.length < 24 ||
      buffer.subarray(12, 16).toString('ascii') !== 'IHDR'
    ) {
      throw new ImageDecodeError(
        'CORRUPT_IMAGE',
        'PNG buffer is truncated or missing a valid IHDR header chunk.',
      );
    }

    const headerWidth = buffer.readUInt32BE(16);
    const headerHeight = buffer.readUInt32BE(20);
    validateDimensions(headerWidth, headerHeight);

    let decoded: PNG;
    try {
      decoded = PNG.sync.read(buffer);
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Unknown PNG parse error';
      throw new ImageDecodeError('CORRUPT_IMAGE', `Failed to decode PNG image: ${reason}`);
    }

    validateDimensions(decoded.width, decoded.height);
    const rgba = toExactUint8Array(decoded.data, decoded.width, decoded.height);

    return {
      width: decoded.width,
      height: decoded.height,
      rgba,
      format: 'png',
    };
  }

  if (isJpegMagic(buffer)) {
    let decoded: ReturnType<typeof jpeg.decode>;
    try {
      decoded = jpeg.decode(buffer, {
        useTArray: true,
        formatAsRGBA: true,
        maxResolutionInMP: 30,
      });
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Unknown JPEG parse error';
      if (reason.toLowerCase().includes('resolution') || reason.toLowerCase().includes('dimension')) {
        throw new ImageDecodeError('INVALID_DIMENSIONS', `JPEG dimensions exceed limit: ${reason}`);
      }
      throw new ImageDecodeError('CORRUPT_IMAGE', `Failed to decode JPEG image: ${reason}`);
    }

    validateDimensions(decoded.width, decoded.height);
    const rgba = toExactUint8Array(decoded.data, decoded.width, decoded.height);

    return {
      width: decoded.width,
      height: decoded.height,
      rgba,
      format: 'jpeg',
    };
  }

  throw new ImageDecodeError(
    'UNSUPPORTED_FORMAT',
    'Unsupported image magic bytes. Please upload a valid PNG or JPEG image.',
  );
}
