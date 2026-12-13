import type {
  CnnLocalFeatures,
  ConditionId,
  DermatologicalBiomarkers,
  FeatureContribution,
  ScreeningResult,
  TriageUrgency,
} from '@shared/types';

export interface BiomarkerDescriptor {
  key: keyof DermatologicalBiomarkers;
  label: string;
  description: string;
  abcdeTag?: string;
}

export interface CnnLocalDescriptor {
  key: keyof CnnLocalFeatures;
  label: string;
  description: string;
}

export interface ContributionCategoryMeta {
  label: string;
  badgeClass: string;
  barClass: string;
}

export interface TriageDisplayMeta {
  label: string;
  shortLabel: string;
  tone: 'emerald' | 'amber' | 'rose';
  badgeClass: string;
  panelClass: string;
  accentBorderClass: string;
}

export interface ScreeningExportReport {
  reportVersion: '1.0';
  exportedAt: string;
  institution: string;
  ieeeReference: string;
  disclaimer: string;
  screening: ScreeningResult;
}

function clampUnit(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

/**
 * Normalizes a 4x4 ViT softmax patch weight relative to [minPatchWeight, maxPatchWeight]
 * so focal regions retain crisp visual contrast even when softmax weights sit around 0.04-0.25.
 */
export function normalizeAttentionCellIntensity(
  weight: number,
  maxPatchWeight: number,
  minPatchWeight = 0,
): number {
  const safeWeight = Number.isFinite(weight) ? Math.max(0, weight) : 0;
  const safeMax = Number.isFinite(maxPatchWeight) ? Math.max(0, maxPatchWeight) : 0;
  const safeMin = Number.isFinite(minPatchWeight) ? Math.max(0, minPatchWeight) : 0;

  if (safeMax <= 0) {
    return 0;
  }

  const spread = safeMax - safeMin;
  if (spread < 0.005) {
    return clampUnit(safeWeight / Math.max(0.01, safeMax));
  }

  return clampUnit((safeWeight - safeMin) / spread);
}

/**
 * Maps a normalized [0..1] attention intensity along a clinical thermal gradient:
 * cool sky/teal (low) -> warm amber (mid) -> coral/crimson (peak), scaled by opacity.
 */
export function getAttentionOverlayRgba(intensity: number, opacity: number): string {
  const t = clampUnit(intensity);
  const alphaBase = clampUnit(opacity);

  const low: [number, number, number] = [14, 165, 233];
  const mid: [number, number, number] = [245, 158, 11];
  const peak: [number, number, number] = [225, 29, 72];

  let r: number;
  let g: number;
  let b: number;

  if (t <= 0.5) {
    const localT = t / 0.5;
    r = Math.round(low[0] + (mid[0] - low[0]) * localT);
    g = Math.round(low[1] + (mid[1] - low[1]) * localT);
    b = Math.round(low[2] + (mid[2] - low[2]) * localT);
  } else {
    const localT = (t - 0.5) / 0.5;
    r = Math.round(mid[0] + (peak[0] - mid[0]) * localT);
    g = Math.round(mid[1] + (peak[1] - mid[1]) * localT);
    b = Math.round(mid[2] + (peak[2] - mid[2]) * localT);
  }

  const effectiveAlpha =
    alphaBase === 0 ? 0 : Number((alphaBase * (0.38 + 0.62 * t)).toFixed(3));

  return `rgba(${r}, ${g}, ${b}, ${effectiveAlpha})`;
}

/**
 * Formats a [0..1] ratio safely as a bounded percentage string.
 */
export function formatPercent(value: number, decimals = 0): string {
  const clamped = clampUnit(value);
  const safeDecimals = Number.isInteger(decimals)
    ? Math.max(0, Math.min(4, decimals))
    : 0;
  return `${(clamped * 100).toFixed(safeDecimals)}%`;
}

export const BIOMARKER_META: readonly BiomarkerDescriptor[] = [
  {
    key: 'erythemaIndex',
    label: 'Erythema Index',
    description: 'Hemoglobin redness intensity across lesion pixels vs. surrounding skin.',
  },
  {
    key: 'melaninIndex',
    label: 'Melanin Index',
    description: 'Pigment concentration depth distinguishing nevi and hyperpigmentation.',
  },
  {
    key: 'colorVariegation',
    label: 'Color Variegation',
    description: 'Multi-tonal chromatic spread across brown, tan, red, and dark hues.',
    abcdeTag: 'C · ABCDE',
  },
  {
    key: 'borderIrregularity',
    label: 'Border Irregularity',
    description: 'Isoperimetric edge complexity measuring jagged or notched lesion contours.',
    abcdeTag: 'B · ABCDE',
  },
  {
    key: 'asymmetryScore',
    label: 'Asymmetry Score',
    description: 'Geometric and chromatic bilateral mismatch across lesion axes.',
    abcdeTag: 'A · ABCDE',
  },
  {
    key: 'textureRoughness',
    label: 'Texture Roughness',
    description: 'Micro-surface relief variance indicating dryness, lichenification, or crusting.',
  },
  {
    key: 'scalingScore',
    label: 'Scaling Score',
    description: 'Bright desaturated keratin flaking characteristic of plaques and dry patches.',
  },
  {
    key: 'lesionCoverageRatio',
    label: 'Lesion Coverage',
    description: 'Fraction of segmented 224×224 skin pixels occupied by active lesion ROI.',
  },
] as const;

export const CNN_LOCAL_META: readonly CnnLocalDescriptor[] = [
  {
    key: 'sobelEdgeDensity',
    label: 'Sobel Edge Density',
    description: 'High-frequency spatial gradient strength outlining sharp lesion margins.',
  },
  {
    key: 'microTextureEnergy',
    label: 'Micro-Texture Energy',
    description: 'Local 3×3 Laplacian intensity variance capturing fine epidermal surface detail.',
  },
  {
    key: 'papulePustuleScore',
    label: 'Papule / Pustule (DoG)',
    description: 'Difference-of-Gaussians localized bump peaks typical of acneiform lesions.',
  },
  {
    key: 'annularRingScore',
    label: 'Annular Ring Score',
    description: 'Radial border-vs-center contrast detecting ring-shaped peripheral activity.',
  },
  {
    key: 'plaqueSharpness',
    label: 'Plaque Sharpness',
    description: 'Boundary transition steepness separating well-demarcated plaques.',
  },
  {
    key: 'diffuseFlushScore',
    label: 'Diffuse Flush Score',
    description: 'Smooth widespread erythematous continuity seen in urticaria and contact flares.',
  },
] as const;

export const CONTRIBUTION_CATEGORY_META: Record<
  FeatureContribution['category'],
  ContributionCategoryMeta
> = {
  visual_biomarker: {
    label: 'Visual Biomarker',
    badgeClass: 'bg-teal-100 text-teal-900 ring-1 ring-teal-300',
    barClass: 'bg-clinical-600',
  },
  cnn_local: {
    label: 'CNN Local Filter',
    badgeClass: 'bg-sky-100 text-sky-900 ring-1 ring-sky-300',
    barClass: 'bg-sky-600',
  },
  vit_attention: {
    label: 'ViT 4×4 Attention',
    badgeClass: 'bg-indigo-100 text-indigo-900 ring-1 ring-indigo-300',
    barClass: 'bg-indigo-600',
  },
  symptom: {
    label: 'Patient Symptom',
    badgeClass: 'bg-amber-100 text-amber-900 ring-1 ring-amber-300',
    barClass: 'bg-amber-500',
  },
};

export const TRIAGE_META: Record<TriageUrgency, TriageDisplayMeta> = {
  routine: {
    label: 'Routine Monitoring',
    shortLabel: 'Routine',
    tone: 'emerald',
    badgeClass: 'bg-emerald-100 text-emerald-900 ring-1 ring-emerald-300',
    panelClass: 'border-emerald-200 bg-emerald-50/80 text-emerald-950',
    accentBorderClass: 'border-l-4 border-l-emerald-600',
  },
  recommended_visit: {
    label: 'Recommended Dermatology Visit',
    shortLabel: 'Recommended Visit',
    tone: 'amber',
    badgeClass: 'bg-amber-100 text-amber-950 ring-1 ring-amber-300',
    panelClass: 'border-amber-300 bg-amber-50/85 text-amber-950',
    accentBorderClass: 'border-l-4 border-l-amber-500',
  },
  prompt_evaluation: {
    label: 'Prompt Clinical Evaluation',
    shortLabel: 'Prompt Evaluation',
    tone: 'rose',
    badgeClass: 'bg-rose-100 text-rose-950 ring-1 ring-rose-300',
    panelClass: 'border-rose-300 bg-rose-50/85 text-rose-950',
    accentBorderClass: 'border-l-4 border-l-rose-600',
  },
};

function padTwo(value: number): string {
  return String(value).padStart(2, '0');
}

/**
 * Formats an export filename in UTC (`skin-screening-{condition}-{YYYYMMDD-HHmmss}.json`).
 */
export function formatReportFilename(condition: ConditionId, date: Date = new Date()): string {
  const safeDate = Number.isNaN(date.getTime()) ? new Date() : date;
  const datePart = `${safeDate.getUTCFullYear()}${padTwo(safeDate.getUTCMonth() + 1)}${padTwo(
    safeDate.getUTCDate(),
  )}`;
  const timePart = `${padTwo(safeDate.getUTCHours())}${padTwo(
    safeDate.getUTCMinutes(),
  )}${padTwo(safeDate.getUTCSeconds())}`;

  return `skin-screening-${condition}-${datePart}-${timePart}.json`;
}

/**
 * Builds a structured, self-contained JSON report containing disclaimer, IEEE citation,
 * timestamp, and full multimodal screening payload without mutating the input object.
 */
export function buildScreeningReportJson(
  result: ScreeningResult,
  exportedAt?: string,
): ScreeningExportReport {
  return {
    reportVersion: '1.0',
    exportedAt: exportedAt ?? new Date().toISOString(),
    institution: 'Velammal Institute of Technology - Dept. of CSE (2026-2027)',
    ieeeReference: result.ieeeComparison.doi,
    disclaimer: result.disclaimer,
    screening: result,
  };
}
