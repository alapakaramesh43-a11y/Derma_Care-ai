import { describe, expect, it } from 'vitest';
import {
  CONDITION_IDS,
  CONDITION_LABELS,
  MEDICAL_DISCLAIMER,
  TRIAGE_URGENCIES,
} from '@shared/schemas';
import type { ScreeningResult } from '@shared/types';
import {
  BIOMARKER_META,
  CNN_LOCAL_META,
  CONTRIBUTION_CATEGORY_META,
  TRIAGE_META,
  buildScreeningReportJson,
  formatPercent,
  formatReportFilename,
  getAttentionOverlayRgba,
  normalizeAttentionCellIntensity,
} from '../visualHelpers';

function buildSampleScreeningResult(): ScreeningResult {
  const cells = Array.from({ length: 16 }, (_, idx) => {
    const row = Math.floor(idx / 4);
    const col = idx % 4;
    const isPeak = row === 1 && col === 2;
    return {
      row,
      col,
      weight: isPeak ? 0.24 : 0.0506,
      erythema: isPeak ? 0.78 : 0.22,
      pigmentation: 0.18,
      texture: isPeak ? 0.72 : 0.35,
      lesionFraction: isPeak ? 0.85 : 0.12,
      dominantSignal: isPeak ? 'Erythema & micro-scaling peak' : 'Surrounding skin baseline',
    };
  });

  const grid = Array.from({ length: 4 }, (_, r) =>
    Array.from({ length: 4 }, (_, c) => (r === 1 && c === 2 ? 0.24 : 0.0506)),
  );

  return {
    condition: 'eczema',
    conditionLabel: CONDITION_LABELS.eczema,
    probabilities: CONDITION_IDS.map((conditionId, idx) => ({
      conditionId,
      label: CONDITION_LABELS[conditionId],
      probability: idx === 0 ? 0.7 : 0.05,
      visualScore: idx === 0 ? 0.82 : 0.18,
      symptomScore: idx === 0 ? 0.76 : 0.14,
      fusedLogit: idx === 0 ? 0.8 : 0.16,
    })),
    quality: {
      passed: true,
      qualityScore: 0.89,
      sharpness: 0.84,
      brightness: 0.62,
      contrast: 0.74,
      skinCoverage: 0.91,
      warnings: [],
    },
    visualFeatures: {
      biomarkers: {
        erythemaIndex: 0.74,
        melaninIndex: 0.21,
        colorVariegation: 0.28,
        borderIrregularity: 0.36,
        asymmetryScore: 0.31,
        textureRoughness: 0.69,
        scalingScore: 0.58,
        lesionCoverageRatio: 0.44,
      },
      cnnLocal: {
        sobelEdgeDensity: 0.52,
        microTextureEnergy: 0.68,
        papulePustuleScore: 0.14,
        annularRingScore: 0.12,
        plaqueSharpness: 0.33,
        diffuseFlushScore: 0.41,
      },
      vitAttention: {
        gridSize: 4,
        cells,
        grid,
        focalConcentration: 0.55,
        globalDispersion: 0.64,
        maxPatchWeight: 0.24,
      },
    },
    symptoms: {
      itching: 8,
      redness: 7,
      pain: 1,
      swelling: 2,
      duration: 'weeks',
    },
    uncertainty: {
      isUncertain: false,
      calibratedConfidence: 0.82,
      normalizedEntropy: 0.41,
      topMargin: 0.65,
      modalityAgreement: 0.91,
      reasons: [],
    },
    contributions: [
      {
        feature: 'Erythema / Hemoglobin Index',
        category: 'visual_biomarker',
        weight: 0.34,
        explanation: 'Elevated erythema in segmented ROI.',
      },
      {
        feature: 'Reported Itching & Redness',
        category: 'symptom',
        weight: 0.32,
        explanation: 'High reported pruritus reinforces eczema prior.',
      },
    ],
    recommendations: {
      amRoutine: ['Gentle fragrance-free cleanser', 'Ceramide barrier cream'],
      pmRoutine: ['Lukewarm rinse', 'Occlusive ointment on dry patches'],
      safeActives: ['Ceramides', 'Colloidal oatmeal'],
      ingredientsToAvoid: ['Fragrance', 'Denatured alcohol'],
      nutritionFoods: ['Fatty fish rich in omega-3'],
      micronutrients: ['Omega-3 EPA/DHA', 'Vitamin D'],
      hydrationGuidance: 'Maintain steady daily water intake and indoor humidity.',
      triggersToLimit: ['Ultra-processed sugary foods'],
      symptomAdaptations: ['High itch reported: use cool compress before moisturizer.'],
    },
    triage: {
      urgency: 'recommended_visit',
      headline: 'Schedule a Routine Dermatology Consultation',
      rationale: 'Persistent barrier inflammation benefits from clinical confirmation.',
      redFlags: ['Spreading yellow crusting or fever'],
      recommendedAction: 'Book an outpatient skin review within 1–2 weeks.',
    },
    disclaimer: MEDICAL_DISCLAIMER,
    ieeeComparison: {
      basePaperTitle: 'Skin Disease Detection using a Hybrid CNN and Vision Transformer Model',
      basePaperAuthors: 'Namasivayam et al.',
      venue: 'IEEE ICCMC 2026',
      doi: '10.1109/ICCMC69250.2026.11625204',
      gapsAddressed: [
        {
          aspect: 'Input Modality',
          basePaperLimitation: 'Image-only CNN+ViT model',
          platformExtension: 'Multimodal image + symptom fusion',
        },
      ],
    },
    processedDimensions: {
      width: 224,
      height: 224,
    },
  };
}

describe('visualHelpers', () => {
  it('normalizes 4x4 ViT attention cell intensity across min/max, uniform, and zero-max edge cases', () => {
    expect(normalizeAttentionCellIntensity(0.04, 0.24, 0.04)).toBe(0);
    expect(normalizeAttentionCellIntensity(0.14, 0.24, 0.04)).toBeCloseTo(0.5, 6);
    expect(normalizeAttentionCellIntensity(0.24, 0.24, 0.04)).toBe(1);

    // Clamping outside bounds
    expect(normalizeAttentionCellIntensity(0.3, 0.24, 0.04)).toBe(1);
    expect(normalizeAttentionCellIntensity(0.01, 0.24, 0.04)).toBe(0);

    // Uniform cells where spread < 0.005 fall back cleanly
    expect(normalizeAttentionCellIntensity(0.0625, 0.0625, 0.0625)).toBe(1);

    // Zero or invalid maxPatchWeight returns 0 safely
    expect(normalizeAttentionCellIntensity(0.1, 0, 0)).toBe(0);
    expect(normalizeAttentionCellIntensity(Number.NaN, 0.2, 0)).toBe(0);
  });

  it('produces valid rgba(...) thermal ramp strings across intensities and clamped opacities', () => {
    const rgbaPattern = /^rgba\(\d{1,3},\s*\d{1,3},\s*\d{1,3},\s*(0|1|0?\.\d+)\)$/;

    const low = getAttentionOverlayRgba(0, 0.55);
    const mid = getAttentionOverlayRgba(0.5, 0.55);
    const high = getAttentionOverlayRgba(1, 0.55);

    expect(low).toMatch(rgbaPattern);
    expect(mid).toMatch(rgbaPattern);
    expect(high).toMatch(rgbaPattern);

    expect(low).not.toBe(mid);
    expect(mid).not.toBe(high);

    // Zero or negative opacity clamps to alpha 0
    expect(getAttentionOverlayRgba(0.8, 0)).toMatch(/,\s*0\)$/);
    expect(getAttentionOverlayRgba(0.8, -0.4)).toMatch(/,\s*0\)$/);

    // Opacity > 1 clamps cleanly to 1 at peak intensity
    expect(getAttentionOverlayRgba(1, 1.8)).toMatch(/,\s*1\)$/);
  });

  it('formats percentages safely within [0..100%]', () => {
    expect(formatPercent(0)).toBe('0%');
    expect(formatPercent(0.642)).toBe('64%');
    expect(formatPercent(0.642, 1)).toBe('64.2%');
    expect(formatPercent(-0.25, 1)).toBe('0.0%');
    expect(formatPercent(1.4)).toBe('100%');
    expect(formatPercent(Number.NaN)).toBe('0%');
  });

  it('defines display metadata for all 3 triage urgencies, 8 biomarkers, 6 CNN features, and 4 categories', () => {
    for (const urgency of TRIAGE_URGENCIES) {
      const meta = TRIAGE_META[urgency];
      expect(meta.label.length).toBeGreaterThan(0);
      expect(meta.shortLabel.length).toBeGreaterThan(0);
      expect(meta.badgeClass.length).toBeGreaterThan(0);
      expect(meta.panelClass.length).toBeGreaterThan(0);
    }

    expect(BIOMARKER_META).toHaveLength(8);
    expect(CNN_LOCAL_META).toHaveLength(6);
    expect(Object.keys(CONTRIBUTION_CATEGORY_META).sort()).toEqual([
      'cnn_local',
      'symptom',
      'visual_biomarker',
      'vit_attention',
    ]);
  });

  it('formats deterministic UTC report filenames and builds export JSON without mutating input', () => {
    const fixedDate = new Date('2026-12-13T07:30:45.000Z');
    expect(formatReportFilename('pigmented_lesion', fixedDate)).toBe(
      'skin-screening-pigmented_lesion-20261213-073045.json',
    );

    const sampleResult = buildSampleScreeningResult();
    const snapshotBefore = structuredClone(sampleResult);
    const exportedAt = '2026-12-13T07:30:45.000Z';

    const report = buildScreeningReportJson(sampleResult, exportedAt);

    expect(report.reportVersion).toBe('1.0');
    expect(report.exportedAt).toBe(exportedAt);
    expect(report.institution).toContain('Velammal Institute of Technology');
    expect(report.ieeeReference).toBe('10.1109/ICCMC69250.2026.11625204');
    expect(report.disclaimer).toBe(MEDICAL_DISCLAIMER);
    expect(report.screening).toEqual(sampleResult);
    expect(sampleResult).toEqual(snapshotBefore);
  });
});
