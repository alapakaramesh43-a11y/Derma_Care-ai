import type { ImageQualityReport } from '../../shared/types';
import { TARGET_SIZE, type PreprocessedImage } from './preprocess';

function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

function isLikelySkinOrLesionPixel(r: number, g: number, b: number, lum: number): boolean {
  const maxRgb = Math.max(r, g, b);
  const minRgb = Math.min(r, g, b);
  const chroma = maxRgb - minRgb;

  // Reject pure/near-grayscale synthetic frames (except bright white scale/highlight) and blue/green dominant frames
  if ((chroma < 6 && lum < 230) || b > r * 1.15 || g > r * 1.12) {
    return false;
  }

  const warmSkin = r > g * 0.92 && r > b * 1.05 && r > 40;
  const erythematous = r - g > 18 && r > b;
  const melaninPigmented = r >= b && g >= b * 0.78 && r >= g * 0.9 && lum < 220;

  return warmSkin || erythematous || melaninPigmented;
}

/**
 * Evaluates image exposure, contrast, focus sharpness (4-neighbor Laplacian variance),
 * and skin-tone/lesion framing coverage on the standardized 224x224 tensor.
 */
export function assessImageQuality(img: PreprocessedImage): ImageQualityReport {
  const { rgba, luminance } = img;
  const totalPixels = TARGET_SIZE * TARGET_SIZE;

  let lumSum = 0;
  let lumSqSum = 0;
  let skinPixels = 0;

  for (let i = 0; i < totalPixels; i++) {
    const lum = luminance[i];
    lumSum += lum;
    lumSqSum += lum * lum;

    const p = i * 4;
    if (isLikelySkinOrLesionPixel(rgba[p], rgba[p + 1], rgba[p + 2], lum)) {
      skinPixels++;
    }
  }

  const rawBrightness = lumSum / totalPixels;
  const lumVariance = Math.max(0, lumSqSum / totalPixels - rawBrightness * rawBrightness);
  const rawContrast = Math.sqrt(lumVariance);
  const skinCoverage = clamp01(skinPixels / totalPixels);

  // 4-neighbor Laplacian variance over interior pixels (1..222, 1..222)
  let lapSum = 0;
  let lapSqSum = 0;
  const interiorCount = (TARGET_SIZE - 2) * (TARGET_SIZE - 2);

  for (let y = 1; y < TARGET_SIZE - 1; y++) {
    const rowOffset = y * TARGET_SIZE;
    for (let x = 1; x < TARGET_SIZE - 1; x++) {
      const idx = rowOffset + x;
      const lap =
        luminance[idx] * -4 +
        luminance[idx - 1] +
        luminance[idx + 1] +
        luminance[idx - TARGET_SIZE] +
        luminance[idx + TARGET_SIZE];
      lapSum += lap;
      lapSqSum += lap * lap;
    }
  }

  const meanLap = lapSum / interiorCount;
  const rawSharpness = Math.max(0, lapSqSum / interiorCount - meanLap * meanLap);

  const warnings: string[] = [];
  if (rawBrightness < 42) {
    warnings.push('Image is too dark / underexposed; use brighter indirect lighting.');
  }
  if (rawBrightness > 228) {
    warnings.push('Image is overexposed / washed out; reduce direct flash or glare.');
  }
  if (rawContrast < 9) {
    warnings.push('Very low image contrast; lesion boundaries are hard to distinguish.');
  }
  if (rawSharpness < 18) {
    warnings.push('Image appears blurry or out of focus; hold camera steady and refocus.');
  }
  if (skinCoverage < 0.2) {
    warnings.push('Insufficient skin area detected in frame; center the affected skin region.');
  }

  // Normalized unit-interval quality indicators matching shared ImageQualityReportSchema
  const brightness = clamp01(rawBrightness / 255);
  const contrast = clamp01(rawContrast / 64);
  const sharpness = clamp01(rawSharpness / 200);

  const sharpnessScore = clamp01(rawSharpness / 100);
  const contrastScore = clamp01(rawContrast / 32);
  const coverageScore = clamp01(skinCoverage / 0.75);

  let exposureScore = 1;
  if (rawBrightness < 80) {
    exposureScore = clamp01((rawBrightness - 15) / (80 - 15));
  } else if (rawBrightness > 195) {
    exposureScore = clamp01((248 - rawBrightness) / (248 - 195));
  }

  const baseQuality =
    0.3 * sharpnessScore +
    0.25 * exposureScore +
    0.2 * contrastScore +
    0.25 * coverageScore;

  const warningPenalty = warnings.length > 0 ? Math.pow(0.65, warnings.length) : 1;
  const qualityScore = clamp01(baseQuality * warningPenalty);

  if (warnings.length === 0 && qualityScore < 0.45) {
    warnings.push('Overall image quality is marginal; capture a clearer, well-lit close-up.');
  }

  const passed = warnings.length === 0 && qualityScore >= 0.45;

  return {
    passed,
    qualityScore,
    sharpness,
    brightness,
    contrast,
    skinCoverage,
    warnings,
  };
}
