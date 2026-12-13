import { describe, expect, it } from 'vitest';
import { PNG } from 'pngjs';
import jpeg from 'jpeg-js';
import { ImageQualityReportSchema, VisualFeaturesSchema } from '@shared/schemas';
import { decodeImageBuffer, ImageDecodeError } from '../imageDecoder';
import { preprocessTo224, TARGET_SIZE } from '../preprocess';
import { assessImageQuality } from '../qualityGate';
import { extractVisualFeatures } from '../visualFeatures';

function clampByte(value: number): number {
  return value < 0 ? 0 : value > 255 ? 255 : Math.round(value);
}

function deterministicHashTexture(x: number, y: number): number {
  const n = ((x * 73 + y * 139) ^ (x * 19 - y * 41)) & 15;
  return n - 7;
}

function naturalSkinColor(x: number, y: number): [number, number, number] {
  const shade = Math.sin(x / 36) * 14 + Math.cos(y / 34) * 13;
  const micro = deterministicHashTexture(x, y) * 1.1;
  const r = clampByte(212 + shade + micro);
  const g = clampByte(168 + shade * 0.85 + micro * 0.9);
  const b = clampByte(138 + shade * 0.75 + micro * 0.8);
  return [r, g, b];
}

function encodePng(
  width: number,
  height: number,
  pixelFn: (x: number, y: number) => [number, number, number],
): Buffer {
  const png = new PNG({ width, height });
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const [r, g, b] = pixelFn(x, y);
      png.data[idx] = r;
      png.data[idx + 1] = g;
      png.data[idx + 2] = b;
      png.data[idx + 3] = 255;
    }
  }
  return PNG.sync.write(png);
}

function makeHealthySkinPng(width = 256, height = 256): Buffer {
  return encodePng(width, height, (x, y) => naturalSkinColor(x, y));
}

function makeHealthySkinJpeg(width = 360, height = 220): Buffer {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const [r, g, b] = naturalSkinColor(x, y);
      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = 255;
    }
  }
  return Buffer.from(jpeg.encode({ data, width, height }, 92).data);
}

function makePsoriasisPlaquePng(): Buffer {
  return encodePng(224, 224, (x, y) => {
    const dx = x - 112;
    const dy = y - 112;
    const normDist = (dx * dx) / (46 * 46) + (dy * dy) / (38 * 38);
    if (normDist <= 1) {
      const micro = deterministicHashTexture(x, y);
      const isScaleFleck =
        (x * 13 + y * 29) % 19 < 4 || Math.sin(x * 0.52) * Math.cos(y * 0.48) > 0.56;
      if (isScaleFleck) {
        return [
          clampByte(236 + micro * 0.5),
          clampByte(233 + micro * 0.5),
          clampByte(231 + micro * 0.5),
        ];
      }
      return [
        clampByte(214 + micro * 0.8),
        clampByte(76 + micro * 0.8),
        clampByte(74 + micro * 0.7),
      ];
    }
    return naturalSkinColor(x, y);
  });
}

function makePigmentedAsymmetricPng(): Buffer {
  return encodePng(224, 224, (x, y) => {
    const dx = x - 106;
    const dy = y - 116;
    const dist = Math.hypot(dx, dy);
    const theta = Math.atan2(dy, dx);
    const radiusLimit =
      36 +
      14 * Math.cos(theta) +
      10 * Math.sin(2 * theta) +
      8 * Math.cos(5 * theta) +
      5 * Math.sin(7 * theta);

    if (dist < radiusLimit) {
      const micro = deterministicHashTexture(x, y);
      if (dx < 2 && dy < 10 && dist < radiusLimit * 0.52) {
        return [clampByte(56 + micro), clampByte(37 + micro * 0.8), clampByte(26 + micro * 0.6)];
      }
      if (dist < radiusLimit * 0.74) {
        return [clampByte(106 + micro), clampByte(70 + micro * 0.8), clampByte(45 + micro * 0.6)];
      }
      return [clampByte(154 + micro), clampByte(110 + micro * 0.8), clampByte(74 + micro * 0.6)];
    }

    return naturalSkinColor(x, y);
  });
}

function makeTineaAnnularPng(): Buffer {
  return encodePng(224, 224, (x, y) => {
    const dist = Math.hypot(x - 112, y - 112);
    const micro = deterministicHashTexture(x, y);
    if (dist >= 28 && dist <= 46) {
      return [
        clampByte(216 + micro * 0.9),
        clampByte(82 + micro * 0.8),
        clampByte(78 + micro * 0.7),
      ];
    }
    if (dist < 28) {
      return [
        clampByte(208 + micro * 0.7),
        clampByte(158 + micro * 0.7),
        clampByte(130 + micro * 0.6),
      ];
    }
    return naturalSkinColor(x, y);
  });
}

function makeUniformFlushPng(): Buffer {
  return encodePng(224, 224, (x, y) => {
    const shade = Math.sin(x / 38) * 9 + Math.cos(y / 38) * 9;
    const micro = deterministicHashTexture(x, y);
    return [
      clampByte(218 + shade + micro),
      clampByte(114 + shade * 0.7 + micro * 0.8),
      clampByte(110 + shade * 0.7 + micro * 0.8),
    ];
  });
}

function makeBlurryImagePng(): Buffer {
  return encodePng(224, 224, (x, y) => {
    const d2 = (x - 112) * (x - 112) + (y - 112) * (y - 112);
    const blend = Math.exp(-d2 / (2 * 40 * 40));
    const r = clampByte(206 * (1 - blend) + 190 * blend);
    const g = clampByte(164 * (1 - blend) + 115 * blend);
    const b = clampByte(136 * (1 - blend) + 105 * blend);
    return [r, g, b];
  });
}

function makeDarkImagePng(): Buffer {
  return encodePng(224, 224, (x, y) => {
    const micro = deterministicHashTexture(x, y) * 0.5;
    return [clampByte(28 + micro), clampByte(20 + micro), clampByte(16 + micro)];
  });
}

function makeOverexposedImagePng(): Buffer {
  return encodePng(224, 224, (x, y) => {
    const micro = deterministicHashTexture(x, y) * 0.6;
    return [clampByte(247 + micro), clampByte(241 + micro), clampByte(237 + micro)];
  });
}

function makeBlueNonSkinPng(): Buffer {
  return encodePng(224, 224, (x, y) => {
    const shade = Math.sin(x / 28) * 14 + Math.cos(y / 28) * 14;
    const micro = deterministicHashTexture(x, y) * 1.3;
    return [
      clampByte(34 + shade + micro),
      clampByte(96 + shade + micro),
      clampByte(208 + shade * 0.8 + micro),
    ];
  });
}

describe('Vision Pipeline: Decoding, Preprocessing, Quality Gate & Feature Extraction', () => {
  describe('Decoding & 224x224 Preprocessing', () => {
    it('decodes PNG and rectangular JPEG buffers and center-crops cleanly to 224x224', () => {
      const pngDecoded = decodeImageBuffer(makeHealthySkinPng(280, 240));
      expect(pngDecoded.format).toBe('png');
      expect(pngDecoded.width).toBe(280);
      expect(pngDecoded.height).toBe(240);
      expect(pngDecoded.rgba.length).toBe(280 * 240 * 4);

      const jpegBuf = makeHealthySkinJpeg(360, 220);
      const jpegDecoded = decodeImageBuffer(jpegBuf);
      expect(jpegDecoded.format).toBe('jpeg');
      expect(jpegDecoded.width).toBe(360);
      expect(jpegDecoded.height).toBe(220);

      const pre = preprocessTo224(jpegDecoded);
      expect(pre.width).toBe(TARGET_SIZE);
      expect(pre.height).toBe(TARGET_SIZE);
      expect(pre.rgba.length).toBe(224 * 224 * 4);
      expect(pre.luminance.length).toBe(224 * 224);
      expect(pre.pngBase64.startsWith('data:image/png;base64,')).toBe(true);
    });

    it('rejects forged oversized PNG IHDR dimensions before pixel allocation', () => {
      const forgedPng = Buffer.alloc(32);
      // PNG magic
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(forgedPng, 0);
      // IHDR length = 13, type = IHDR
      forgedPng.writeUInt32BE(13, 8);
      forgedPng.write('IHDR', 12, 'ascii');
      // Huge 100000x100000 dimensions
      forgedPng.writeUInt32BE(100000, 16);
      forgedPng.writeUInt32BE(100000, 20);

      expect(() => decodeImageBuffer(forgedPng)).toThrowError(ImageDecodeError);
      try {
        decodeImageBuffer(forgedPng);
      } catch (err) {
        expect(err).toBeInstanceOf(ImageDecodeError);
        expect((err as ImageDecodeError).code).toBe('INVALID_DIMENSIONS');
      }
    });

    it('produces bit-identical visual features and quality reports across repeated runs', () => {
      const buf = makePsoriasisPlaquePng();
      const pre1 = preprocessTo224(decodeImageBuffer(buf));
      const pre2 = preprocessTo224(decodeImageBuffer(buf));

      const q1 = assessImageQuality(pre1);
      const q2 = assessImageQuality(pre2);
      const f1 = extractVisualFeatures(pre1);
      const f2 = extractVisualFeatures(pre2);

      expect(q1).toEqual(q2);
      expect(f1).toEqual(f2);
      expect(() => ImageQualityReportSchema.parse(q1)).not.toThrow();
      expect(() => VisualFeaturesSchema.parse(f1)).not.toThrow();
    });

    it('rejects empty, corrupt, undersized, and WebP buffers with ImageDecodeError', () => {
      expect(() => decodeImageBuffer(Buffer.alloc(0))).toThrowError(ImageDecodeError);

      try {
        decodeImageBuffer(Buffer.alloc(0));
      } catch (err) {
        expect(err).toBeInstanceOf(ImageDecodeError);
        expect((err as ImageDecodeError).code).toBe('EMPTY_BUFFER');
      }

      const webpHeader = Buffer.from('RIFF\x24\x00\x00\x00WEBPVP8 ', 'ascii');
      try {
        decodeImageBuffer(webpHeader);
        expect.unreachable('Expected WebP buffer to throw');
      } catch (err) {
        expect(err).toBeInstanceOf(ImageDecodeError);
        expect((err as ImageDecodeError).code).toBe('UNSUPPORTED_FORMAT');
      }

      const corruptPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4, 5]);
      try {
        decodeImageBuffer(corruptPng);
        expect.unreachable('Expected corrupt PNG to throw');
      } catch (err) {
        expect(err).toBeInstanceOf(ImageDecodeError);
        expect((err as ImageDecodeError).code).toBe('CORRUPT_IMAGE');
      }

      const corruptJpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 2, 3]);
      expect(() => decodeImageBuffer(corruptJpeg)).toThrowError(ImageDecodeError);

      const tinyPng = encodePng(10, 10, () => [200, 160, 140]);
      try {
        decodeImageBuffer(tinyPng);
        expect.unreachable('Expected tiny PNG to throw');
      } catch (err) {
        expect(err).toBeInstanceOf(ImageDecodeError);
        expect((err as ImageDecodeError).code).toBe('INVALID_DIMENSIONS');
      }
    });
  });

  describe('Image Quality Gate', () => {
    it('passes well-lit textured skin images (PNG and JPEG)', () => {
      const pngQuality = assessImageQuality(preprocessTo224(decodeImageBuffer(makeHealthySkinPng())));
      expect(pngQuality.passed).toBe(true);
      expect(pngQuality.warnings).toEqual([]);
      expect(pngQuality.qualityScore).toBeGreaterThanOrEqual(0.45);
      expect(pngQuality.skinCoverage).toBeGreaterThan(0.8);

      const jpegQuality = assessImageQuality(
        preprocessTo224(decodeImageBuffer(makeHealthySkinJpeg())),
      );
      expect(jpegQuality.passed).toBe(true);
      expect(jpegQuality.warnings).toEqual([]);
    });

    it('flags dark, overexposed, blurry, and non-skin images with descriptive warnings', () => {
      const dark = assessImageQuality(preprocessTo224(decodeImageBuffer(makeDarkImagePng())));
      expect(dark.passed).toBe(false);
      expect(dark.warnings.some((w) => w.toLowerCase().includes('dark'))).toBe(true);

      const bright = assessImageQuality(
        preprocessTo224(decodeImageBuffer(makeOverexposedImagePng())),
      );
      expect(bright.passed).toBe(false);
      expect(bright.warnings.some((w) => w.toLowerCase().includes('overexposed'))).toBe(true);

      const blurry = assessImageQuality(preprocessTo224(decodeImageBuffer(makeBlurryImagePng())));
      expect(blurry.passed).toBe(false);
      expect(blurry.warnings.some((w) => w.toLowerCase().includes('blurry'))).toBe(true);

      const blue = assessImageQuality(preprocessTo224(decodeImageBuffer(makeBlueNonSkinPng())));
      expect(blue.passed).toBe(false);
      expect(blue.skinCoverage).toBeLessThan(0.2);
      expect(blue.warnings.some((w) => w.toLowerCase().includes('skin area'))).toBe(true);
    });
  });

  describe('Dermatological Biomarkers & Hybrid CNN+ViT Feature Differentiation', () => {
    it('differentiates psoriasis plaque scaling and sharpness from healthy skin', () => {
      const healthy = extractVisualFeatures(preprocessTo224(decodeImageBuffer(makeHealthySkinPng())));
      const psoriasis = extractVisualFeatures(
        preprocessTo224(decodeImageBuffer(makePsoriasisPlaquePng())),
      );

      expect(psoriasis.biomarkers.scalingScore).toBeGreaterThan(healthy.biomarkers.scalingScore);
      expect(psoriasis.biomarkers.scalingScore).toBeGreaterThan(0.35);
      expect(psoriasis.cnnLocal.plaqueSharpness).toBeGreaterThan(healthy.cnnLocal.plaqueSharpness);
      expect(psoriasis.cnnLocal.plaqueSharpness).toBeGreaterThan(0.45);
      expect(psoriasis.biomarkers.erythemaIndex).toBeGreaterThan(healthy.biomarkers.erythemaIndex);
    });

    it('differentiates pigmented asymmetric lesions on melanin, variegation, asymmetry, and border irregularity', () => {
      const healthy = extractVisualFeatures(preprocessTo224(decodeImageBuffer(makeHealthySkinPng())));
      const pigmented = extractVisualFeatures(
        preprocessTo224(decodeImageBuffer(makePigmentedAsymmetricPng())),
      );

      expect(pigmented.biomarkers.melaninIndex).toBeGreaterThan(healthy.biomarkers.melaninIndex);
      expect(pigmented.biomarkers.melaninIndex).toBeGreaterThan(0.45);
      expect(pigmented.biomarkers.colorVariegation).toBeGreaterThan(
        healthy.biomarkers.colorVariegation,
      );
      expect(pigmented.biomarkers.asymmetryScore).toBeGreaterThan(
        healthy.biomarkers.asymmetryScore,
      );
      expect(pigmented.biomarkers.asymmetryScore).toBeGreaterThan(0.3);
      expect(pigmented.biomarkers.borderIrregularity).toBeGreaterThan(
        healthy.biomarkers.borderIrregularity,
      );
      expect(pigmented.biomarkers.borderIrregularity).toBeGreaterThan(0.25);
    });

    it('scores annular ring morphology higher on Tinea than uniform erythematous flush', () => {
      const tinea = extractVisualFeatures(preprocessTo224(decodeImageBuffer(makeTineaAnnularPng())));
      const flush = extractVisualFeatures(preprocessTo224(decodeImageBuffer(makeUniformFlushPng())));

      expect(tinea.cnnLocal.annularRingScore).toBeGreaterThan(flush.cnnLocal.annularRingScore);
      expect(tinea.cnnLocal.annularRingScore).toBeGreaterThan(0.45);
      expect(flush.cnnLocal.diffuseFlushScore).toBeGreaterThan(tinea.cnnLocal.diffuseFlushScore);
    });

    it('produces a normalized 16-cell 4x4 ViT attention grid concentrating weight on central lesions', () => {
      const plaque = extractVisualFeatures(
        preprocessTo224(decodeImageBuffer(makePsoriasisPlaquePng())),
      );
      const { vitAttention } = plaque;

      expect(vitAttention.gridSize).toBe(4);
      expect(vitAttention.cells).toHaveLength(16);

      const weightSum = vitAttention.cells.reduce((acc, cell) => acc + cell.weight, 0);
      expect(weightSum).toBeCloseTo(1.0, 5);

      const centerWeight =
        vitAttention.grid[1][1] +
        vitAttention.grid[1][2] +
        vitAttention.grid[2][1] +
        vitAttention.grid[2][2];
      const cornerWeight =
        vitAttention.grid[0][0] +
        vitAttention.grid[0][3] +
        vitAttention.grid[3][0] +
        vitAttention.grid[3][3];

      expect(centerWeight).toBeGreaterThan(cornerWeight);
      expect(vitAttention.grid[1][1]).toBeGreaterThan(vitAttention.grid[0][0]);
      expect(vitAttention.grid[2][2]).toBeGreaterThan(vitAttention.grid[3][3]);
      expect(vitAttention.focalConcentration).toBeGreaterThan(0.45);
    });
  });
});
