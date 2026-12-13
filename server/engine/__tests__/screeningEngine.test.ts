import { describe, expect, it } from 'vitest';
import { PNG } from 'pngjs';
import jpeg from 'jpeg-js';
import {
  CONDITION_IDS,
  ConditionInfoSchema,
  IeeeBasePaperComparisonSchema,
  MEDICAL_DISCLAIMER,
  ScreeningResultSchema,
} from '@shared/schemas';
import type { ConditionId, SymptomInput } from '@shared/types';
import { ImageDecodeError } from '../imageDecoder';
import { CONDITION_CATALOG, IEEE_2026_COMPARISON } from '../recommendations';
import { runScreeningPipeline } from '../screenPipeline';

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

function encodeJpeg(
  width: number,
  height: number,
  pixelFn: (x: number, y: number) => [number, number, number],
): Buffer {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const [r, g, b] = pixelFn(x, y);
      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = 255;
    }
  }
  return Buffer.from(jpeg.encode({ data, width, height }, 92).data);
}

function makeHealthySkinPng(width = 256, height = 256): Buffer {
  return encodePng(width, height, (x, y) => naturalSkinColor(x, y));
}

function makeHealthySkinJpeg(width = 320, height = 240): Buffer {
  return encodeJpeg(width, height, (x, y) => naturalSkinColor(x, y));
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

function makeEczemaPatchyPng(): Buffer {
  const patches = [
    { cx: 74, cy: 76, rx: 32, ry: 26 },
    { cx: 148, cy: 84, rx: 30, ry: 28 },
    { cx: 88, cy: 148, rx: 34, ry: 26 },
    { cx: 152, cy: 148, rx: 28, ry: 24 },
  ];

  return encodePng(224, 224, (x, y) => {
    const [baseR, baseG, baseB] = naturalSkinColor(x, y);
    let maxWeight = 0;
    for (const p of patches) {
      const d = Math.hypot((x - p.cx) / p.rx, (y - p.cy) / p.ry);
      // Soft feathered edge so plaque border sharpness stays lower than psoriasis
      const w = Math.max(0, Math.min(1, (1.25 - d) / 0.55));
      if (w > maxWeight) maxWeight = w;
    }

    if (maxWeight > 0.02) {
      const rough = deterministicHashTexture(x, y) * 3.8;
      const isDryFlake = (x * 11 + y * 23) % 23 < 3;
      const targetR = isDryFlake ? 228 + rough * 0.4 : 206 + rough;
      const targetG = isDryFlake ? 216 + rough * 0.4 : 112 + rough * 0.85;
      const targetB = isDryFlake ? 208 + rough * 0.4 : 104 + rough * 0.75;
      return [
        clampByte(baseR * (1 - maxWeight) + targetR * maxWeight),
        clampByte(baseG * (1 - maxWeight) + targetG * maxWeight),
        clampByte(baseB * (1 - maxWeight) + targetB * maxWeight),
      ];
    }

    return [baseR, baseG, baseB];
  });
}

function makeAcnePapulesPng(): Buffer {
  const papules = [
    { cx: 64, cy: 68, pustule: true },
    { cx: 102, cy: 62, pustule: false },
    { cx: 146, cy: 70, pustule: true },
    { cx: 76, cy: 104, pustule: false },
    { cx: 114, cy: 96, pustule: true },
    { cx: 156, cy: 108, pustule: false },
    { cx: 68, cy: 144, pustule: true },
    { cx: 108, cy: 136, pustule: false },
    { cx: 144, cy: 148, pustule: true },
    { cx: 124, cy: 168, pustule: false },
    { cx: 88, cy: 168, pustule: true },
    { cx: 132, cy: 118, pustule: false },
  ];

  return encodePng(224, 224, (x, y) => {
    const micro = deterministicHashTexture(x, y);
    for (const p of papules) {
      const d = Math.hypot(x - p.cx, y - p.cy);
      if (d <= 4.4) {
        if (p.pustule && d <= 1.7) {
          return [
            clampByte(218 + micro * 0.4),
            clampByte(148 + micro * 0.4),
            clampByte(128 + micro * 0.4),
          ];
        }
        return [
          clampByte(218 + micro * 0.6),
          clampByte(72 + micro * 0.5),
          clampByte(70 + micro * 0.5),
        ];
      }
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

function makeUrticariaFlushJpeg(): Buffer {
  return encodeJpeg(256, 256, (x, y) => {
    const shade = Math.sin(x / 36) * 18 + Math.cos(y / 34) * 18;
    const micro = deterministicHashTexture(x, y) * 1.1;
    return [
      clampByte(218 + shade + micro),
      clampByte(116 + shade * 0.78 + micro * 0.8),
      clampByte(112 + shade * 0.75 + micro * 0.8),
    ];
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

function makeBorderlineErythematousPng(): Buffer {
  // Broad moderately flushed erythematous skin with very subtle soft patches —
  // intentionally borderline so symptom timing & swelling shift urticaria vs eczema.
  return encodePng(224, 224, (x, y) => {
    const wave = Math.sin(x / 34) * 10 + Math.cos(y / 34) * 10;
    const micro = deterministicHashTexture(x, y) * 1.8;
    const d1 = Math.hypot(x - 86, y - 92);
    const d2 = Math.hypot(x - 142, y - 134);
    const patchBlend = Math.max(
      Math.max(0, 1 - d1 / 52),
      Math.max(0, 1 - d2 / 52),
    );
    return [
      clampByte(214 + wave + micro),
      clampByte(126 - patchBlend * 14 + wave * 0.7 + micro * 0.8),
      clampByte(120 - patchBlend * 14 + wave * 0.7 + micro * 0.8),
    ];
  });
}

function makeBlurryImagePng(): Buffer {
  return encodePng(224, 224, (x, y) => {
    const d2 = (x - 112) * (x - 112) + (y - 112) * (y - 112);
    const blend = Math.exp(-d2 / (2 * 40 * 40));
    return [
      clampByte(206 * (1 - blend) + 190 * blend),
      clampByte(164 * (1 - blend) + 115 * blend),
      clampByte(136 * (1 - blend) + 105 * blend),
    ];
  });
}

function makeDarkImagePng(): Buffer {
  return encodePng(224, 224, (x, y) => {
    const micro = deterministicHashTexture(x, y) * 0.5;
    return [clampByte(28 + micro), clampByte(20 + micro), clampByte(16 + micro)];
  });
}

describe('Multimodal Skin Screening Engine (End-to-End)', () => {
  it('validates Condition Catalog and IEEE 2026 Base Paper Comparison metadata', () => {
    expect(CONDITION_CATALOG).toHaveLength(CONDITION_IDS.length);
    for (const info of CONDITION_CATALOG) {
      expect(() => ConditionInfoSchema.parse(info)).not.toThrow();
    }
    expect(() => IeeeBasePaperComparisonSchema.parse(IEEE_2026_COMPARISON)).not.toThrow();
    expect(IEEE_2026_COMPARISON.doi).toBe('10.1109/ICCMC69250.2026.11625204');
    expect(IEEE_2026_COMPARISON.gapsAddressed).toHaveLength(5);
  });

  describe('End-to-End Condition Screening across all 7 categories (PNG & JPEG)', () => {
    const cases: Array<{
      expected: ConditionId;
      buildBuffer: () => Buffer;
      symptoms: SymptomInput;
      formatLabel: string;
    }> = [
      {
        expected: 'eczema',
        buildBuffer: makeEczemaPatchyPng,
        symptoms: { itching: 9, redness: 6, pain: 1, swelling: 2, duration: 'chronic_months' },
        formatLabel: 'PNG',
      },
      {
        expected: 'psoriasis',
        buildBuffer: makePsoriasisPlaquePng,
        symptoms: { itching: 5, redness: 7, pain: 1, swelling: 2, duration: 'chronic_months' },
        formatLabel: 'PNG',
      },
      {
        expected: 'acne',
        buildBuffer: makeAcnePapulesPng,
        symptoms: { itching: 1, redness: 7, pain: 6, swelling: 5, duration: 'weeks' },
        formatLabel: 'PNG',
      },
      {
        expected: 'tinea',
        buildBuffer: makeTineaAnnularPng,
        symptoms: { itching: 8, redness: 6, pain: 1, swelling: 1, duration: 'weeks' },
        formatLabel: 'PNG',
      },
      {
        expected: 'urticaria_contact',
        buildBuffer: makeUrticariaFlushJpeg,
        symptoms: { itching: 9, redness: 8, pain: 2, swelling: 7, duration: 'acute_days' },
        formatLabel: 'JPEG',
      },
      {
        expected: 'pigmented_lesion',
        buildBuffer: makePigmentedAsymmetricPng,
        symptoms: { itching: 0, redness: 0, pain: 0, swelling: 0, duration: 'chronic_months' },
        formatLabel: 'PNG',
      },
      {
        expected: 'healthy',
        buildBuffer: () => makeHealthySkinJpeg(),
        symptoms: { itching: 0, redness: 0, pain: 0, swelling: 0, duration: 'acute_days' },
        formatLabel: 'JPEG',
      },
    ];

    for (const tc of cases) {
      it(`screens ${tc.expected} (${tc.formatLabel}) cleanly with valid schema and normalized probabilities`, () => {
        const result = runScreeningPipeline(tc.buildBuffer(), tc.symptoms);

        expect(() => ScreeningResultSchema.parse(result)).not.toThrow();
        expect(result.processedDimensions).toEqual({ width: 224, height: 224 });
        expect(result.quality.passed).toBe(true);
        expect(result.condition).toBe(tc.expected);
        expect(result.probabilities[0].conditionId).toBe(tc.expected);

        const probSum = result.probabilities.reduce((acc, item) => acc + item.probability, 0);
        expect(probSum).toBeCloseTo(1.0, 5);

        expect(result.disclaimer).toBe(MEDICAL_DISCLAIMER);
        expect(result.ieeeComparison.doi).toBe('10.1109/ICCMC69250.2026.11625204');
      });
    }
  });

  describe('Multimodal Symptom Fusion Effect', () => {
    it('shifts probabilities and feature contributions on the same borderline image when symptoms change', () => {
      const borderlineImage = makeBorderlineErythematousPng();

      const acuteUrticaria = runScreeningPipeline(borderlineImage, {
        itching: 9,
        redness: 8,
        pain: 1,
        swelling: 8,
        duration: 'acute_days',
      });

      const chronicEczema = runScreeningPipeline(borderlineImage, {
        itching: 8,
        redness: 6,
        pain: 1,
        swelling: 0,
        duration: 'chronic_months',
      });

      const urticariaProbAcute =
        acuteUrticaria.probabilities.find((p) => p.conditionId === 'urticaria_contact')?.probability ?? 0;
      const urticariaProbChronic =
        chronicEczema.probabilities.find((p) => p.conditionId === 'urticaria_contact')?.probability ?? 0;

      const eczemaProbChronic =
        chronicEczema.probabilities.find((p) => p.conditionId === 'eczema')?.probability ?? 0;
      const eczemaProbAcute =
        acuteUrticaria.probabilities.find((p) => p.conditionId === 'eczema')?.probability ?? 0;

      expect(acuteUrticaria.condition).toBe('urticaria_contact');
      expect(urticariaProbAcute).toBeGreaterThan(urticariaProbChronic);
      expect(eczemaProbChronic).toBeGreaterThan(eczemaProbAcute);
      expect(acuteUrticaria.contributions).not.toEqual(chronicEczema.contributions);
      expect(
        acuteUrticaria.contributions.some((c) => c.category === 'symptom') &&
          chronicEczema.contributions.some((c) => c.category === 'symptom'),
      ).toBe(true);
    });
  });

  describe('Uncertainty & Quality Flagging', () => {
    it('flags blurry and dark images as uncertain with populated reasons and lowered confidence', () => {
      const clearResult = runScreeningPipeline(makeHealthySkinPng(), {
        itching: 0,
        redness: 0,
        pain: 0,
        swelling: 0,
        duration: 'acute_days',
      });

      const blurryResult = runScreeningPipeline(makeBlurryImagePng(), {
        itching: 4,
        redness: 5,
        pain: 1,
        swelling: 1,
        duration: 'weeks',
      });

      const darkResult = runScreeningPipeline(makeDarkImagePng(), {
        itching: 4,
        redness: 5,
        pain: 1,
        swelling: 1,
        duration: 'weeks',
      });

      expect(clearResult.uncertainty.isUncertain).toBe(false);

      expect(blurryResult.quality.passed).toBe(false);
      expect(blurryResult.uncertainty.isUncertain).toBe(true);
      expect(blurryResult.uncertainty.reasons.length).toBeGreaterThan(0);
      expect(blurryResult.uncertainty.calibratedConfidence).toBeLessThan(
        clearResult.uncertainty.calibratedConfidence,
      );

      expect(darkResult.quality.passed).toBe(false);
      expect(darkResult.uncertainty.isUncertain).toBe(true);
      expect(darkResult.uncertainty.reasons.some((r) => r.toLowerCase().includes('dark'))).toBe(true);
      expect(darkResult.uncertainty.calibratedConfidence).toBeLessThan(0.5);
    });

    it('flags modality mismatch when severe acute symptoms contradict calm healthy skin', () => {
      const conflictResult = runScreeningPipeline(makeHealthySkinPng(), {
        itching: 2,
        redness: 9,
        pain: 9,
        swelling: 8,
        duration: 'acute_days',
      });

      expect(conflictResult.quality.passed).toBe(true);
      expect(conflictResult.uncertainty.modalityAgreement).toBeLessThan(0.35);
      expect(conflictResult.uncertainty.isUncertain).toBe(true);
      expect(
        conflictResult.uncertainty.reasons.some((r) => r.toLowerCase().includes('mismatch')),
      ).toBe(true);
    });
  });

  describe('Personalized Care, Nutrition & Triage Escalation', () => {
    it('escalates high pain/swelling to prompt_evaluation and adds acute barrier-only adaptations', () => {
      const severeAcne = runScreeningPipeline(makeAcnePapulesPng(), {
        itching: 1,
        redness: 8,
        pain: 8,
        swelling: 7,
        duration: 'weeks',
      });

      expect(severeAcne.triage.urgency).toBe('prompt_evaluation');
      expect(
        severeAcne.recommendations.symptomAdaptations.some((line) =>
          line.toLowerCase().includes('pause all exfoliating acids'),
        ),
      ).toBe(true);
      expect(
        severeAcne.recommendations.amRoutine[0].toLowerCase().includes('acute calm mode'),
      ).toBe(true);
      expect(severeAcne.triage.redFlags.length).toBeGreaterThanOrEqual(3);
    });

    it('escalates pigmented lesion with elevated ABCDE biomarkers to prompt_evaluation', () => {
      const moleResult = runScreeningPipeline(makePigmentedAsymmetricPng(), {
        itching: 0,
        redness: 0,
        pain: 0,
        swelling: 0,
        duration: 'chronic_months',
      });

      expect(moleResult.condition).toBe('pigmented_lesion');
      expect(moleResult.triage.urgency).toBe('prompt_evaluation');
      expect(moleResult.triage.rationale.toLowerCase()).toContain('abcde');
    });

    it('explicitly warns against unprescribed topical steroids for tinea and includes disclaimer + IEEE comparison', () => {
      const tineaResult = runScreeningPipeline(makeTineaAnnularPng(), {
        itching: 8,
        redness: 6,
        pain: 1,
        swelling: 1,
        duration: 'weeks',
      });

      expect(tineaResult.condition).toBe('tinea');
      expect(
        tineaResult.recommendations.ingredientsToAvoid.some(
          (item) =>
            item.toLowerCase().includes('hydrocortisone') ||
            item.toLowerCase().includes('topical steroids'),
        ),
      ).toBe(true);
      expect(tineaResult.disclaimer).toContain('Preliminary Educational Screening Only');
      expect(tineaResult.ieeeComparison.gapsAddressed).toHaveLength(5);
    });
  });

  describe('Input Validation', () => {
    it('rejects out-of-range symptom input with ZodError and corrupt buffers with ImageDecodeError', () => {
      expect(() =>
        runScreeningPipeline(makeHealthySkinPng(), {
          itching: 15,
          redness: 2,
          pain: 1,
          swelling: 0,
          duration: 'days',
        }),
      ).toThrow();

      expect(() =>
        runScreeningPipeline(Buffer.from([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]), {
          itching: 2,
          redness: 2,
          pain: 0,
          swelling: 0,
          duration: 'acute_days',
        }),
      ).toThrowError(ImageDecodeError);
    });
  });
});
