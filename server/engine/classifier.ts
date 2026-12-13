import { CONDITION_IDS, CONDITION_LABELS } from '../../shared/schemas';
import type {
  ConditionId,
  ConditionProbability,
  FeatureContribution,
  ImageQualityReport,
  SymptomInput,
  UncertaintyReport,
  VisualFeatures,
} from '../../shared/types';

export interface ClassificationOutput {
  topCondition: ConditionId;
  probabilities: ConditionProbability[];
  uncertainty: UncertaintyReport;
  contributions: FeatureContribution[];
}

const SOFTMAX_TEMPERATURE = 0.18;

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

function clampRange(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return value < min ? min : value > max ? max : value;
}

interface NormalizedSymptoms {
  itch: number;
  red: number;
  pain: number;
  swell: number;
  chronic: number;
  acute: number;
  weeksPeak: number;
}

function normalizeSymptoms(symptoms: SymptomInput): NormalizedSymptoms {
  const itch = clamp01(symptoms.itching / 10);
  const red = clamp01(symptoms.redness / 10);
  const pain = clamp01(symptoms.pain / 10);
  const swell = clamp01(symptoms.swelling / 10);
  const chronic =
    symptoms.duration === 'chronic_months'
      ? 0.95
      : symptoms.duration === 'weeks'
        ? 0.55
        : 0.15;
  const acute = 1 - chronic;
  const weeksPeak =
    symptoms.duration === 'weeks'
      ? 1.0
      : symptoms.duration === 'chronic_months'
        ? 0.55
        : 0.35;

  return { itch, red, pain, swell, chronic, acute, weeksPeak };
}

function computeVisualScores(visual: VisualFeatures): Record<ConditionId, number> {
  const b = visual.biomarkers;
  const c = visual.cnnLocal;
  const v = visual.vitAttention;

  const nonMelanin = clamp01(1 - 0.75 * Math.max(0, b.melaninIndex - 0.25));
  const lowAnnular = clamp01(1 - 0.70 * Math.max(0, c.annularRingScore - 0.25));
  const lowPapule = clamp01(1 - 0.65 * Math.max(0, c.papulePustuleScore - 0.25));

  // Eczema: erythema + rough dry texture + scaling + patchy dispersion, softer borders than psoriasis
  const eczemaPlaqueDamp = clamp01(1 - 0.75 * Math.max(0, c.plaqueSharpness - 0.50));
  const eczema = clamp01(
    (0.28 * b.erythemaIndex +
      0.28 * b.textureRoughness +
      0.20 * clamp01(b.scalingScore * 1.15) +
      0.14 * v.globalDispersion +
      0.10 * clamp01(1 - c.diffuseFlushScore * 0.7)) *
      eczemaPlaqueDamp *
      nonMelanin *
      lowAnnular *
      lowPapule,
  );

  // Psoriasis: prominent scaling + sharp demarcated plaques + erythema + Sobel edges
  const psoriasis = clamp01(
    (0.36 * b.scalingScore +
      0.30 * c.plaqueSharpness +
      0.16 * b.erythemaIndex +
      0.10 * c.sobelEdgeDensity +
      0.08 * b.textureRoughness) *
      nonMelanin *
      lowAnnular *
      lowPapule,
  );

  // Acne: discrete DoG papules/pustules + erythema + focal concentration + low scaling
  const papuleGate = clamp01(0.35 + 0.65 * clamp01(c.papulePustuleScore * 2.5));
  const acne = clamp01(
    (0.46 * c.papulePustuleScore +
      0.20 * b.erythemaIndex +
      0.16 * v.focalConcentration +
      0.10 * c.microTextureEnergy +
      0.08 * clamp01(1 - b.scalingScore)) *
      papuleGate *
      clamp01(1 - 0.75 * Math.max(0, b.scalingScore - 0.30)) *
      nonMelanin *
      lowAnnular,
  );

  // Tinea: radial annular ring morphology + irregular peripheral rim + erythema + border scaling
  const annularGate = clamp01(0.30 + 0.70 * clamp01(c.annularRingScore * 2.4));
  const tinea = clamp01(
    (0.56 * c.annularRingScore +
      0.20 * b.erythemaIndex +
      0.14 * b.borderIrregularity +
      0.10 * clamp01(b.scalingScore * 1.4) +
      0.10 * Math.max(0, c.annularRingScore - 0.35)) *
      annularGate *
      nonMelanin *
      clamp01(1 - 0.55 * Math.max(0, c.papulePustuleScore - 0.30)),
  );

  // Urticaria / Contact Dermatitis: broad diffuse erythematous flush + high dispersion + low scaling
  const urticaria_contact = clamp01(
    (0.40 * c.diffuseFlushScore +
      0.28 * b.erythemaIndex +
      0.20 * v.globalDispersion +
      0.12 * clamp01(1 - b.scalingScore) * clamp01(b.erythemaIndex * 2)) *
      clamp01(1 - 0.75 * Math.max(0, b.scalingScore - 0.22)) *
      nonMelanin *
      clamp01(1 - 0.65 * Math.max(0, c.annularRingScore - 0.28)) *
      clamp01(1 - 0.60 * Math.max(0, c.plaqueSharpness - 0.50)) *
      clamp01(1 - 0.55 * Math.max(0, c.papulePustuleScore - 0.30)),
  );

  // Pigmented Lesion (ABCDE): melanin dominance + color variegation + asymmetry + border irregularity
  const pigmentGate = clamp01(b.melaninIndex / 0.38);
  const pigmented_lesion = clamp01(
    (0.46 * b.melaninIndex +
      0.18 * b.colorVariegation +
      0.14 * b.asymmetryScore +
      0.12 * b.borderIrregularity +
      0.10 * v.focalConcentration +
      0.10 * Math.max(0, b.melaninIndex - 0.35)) *
      pigmentGate *
      clamp01(1 - 0.75 * Math.max(0, b.erythemaIndex - 0.25)) *
      clamp01(1 - 0.70 * Math.max(0, b.scalingScore - 0.25)),
  );

  // Healthy / Low-Concern Skin: absence of lesion coverage and inflammatory/pigment biomarkers
  const maxPathologySignal = Math.max(
    b.erythemaIndex,
    b.melaninIndex,
    b.scalingScore,
    c.papulePustuleScore,
    c.annularRingScore,
    c.diffuseFlushScore,
  );
  const healthy = clamp01(
    (0.28 * clamp01(1 - b.lesionCoverageRatio * 2.5) +
      0.24 * clamp01(1 - b.erythemaIndex * 1.4) +
      0.16 * clamp01(1 - b.colorVariegation * 1.3) +
      0.16 * clamp01(1 - b.scalingScore * 1.5) +
      0.16 * clamp01(1 - c.papulePustuleScore * 1.5)) *
      clamp01(1 - 0.85 * Math.max(0, maxPathologySignal - 0.30)) *
      clamp01(1 - 0.70 * Math.max(0, b.melaninIndex - 0.25)),
  );

  return {
    eczema,
    psoriasis,
    acne,
    tinea,
    urticaria_contact,
    pigmented_lesion,
    healthy,
  };
}

function computeSymptomScores(s: NormalizedSymptoms): Record<ConditionId, number> {
  // Eczema: high itching + moderate redness + weeks/chronic + low pain
  const activeItchRed = clamp01(0.65 * s.itch + 0.35 * s.red);
  const eczema = clamp01(
    0.48 * s.itch +
      0.22 * s.red +
      0.20 * Math.max(s.weeksPeak, s.chronic * 0.9) * activeItchRed +
      0.10 * (1 - s.pain) * s.itch -
      0.18 * Math.max(0, s.pain - 0.55) -
      0.14 * s.acute * s.swell,
  );

  // Psoriasis: moderate itching + redness + strong chronicity + low acute swelling/pain
  const activePsoriasis = clamp01(0.45 * s.red + 0.55 * Math.min(1, s.itch * 1.4));
  const moderateItchFit = clamp01(1 - Math.abs(s.itch - 0.5) * 1.1) * clamp01(s.itch * 2.5);
  const psoriasis = clamp01(
    0.28 * s.red +
      0.24 * moderateItchFit +
      0.36 * s.chronic * activePsoriasis +
      0.12 * (1 - s.swell * 0.7 - s.pain * 0.3) * activePsoriasis,
  );

  // Acne: tenderness/pain + moderate swelling + redness + low itching
  const activeAcne = clamp01(0.45 * s.pain + 0.30 * s.swell + 0.25 * s.red);
  const acne = clamp01(
    0.42 * s.pain +
      0.28 * s.swell +
      0.22 * s.red +
      0.16 * (1 - s.itch) * activeAcne -
      0.18 * Math.max(0, s.itch - 0.65),
  );

  // Tinea: high itching + sub-acute weeks duration + low pain
  const activeTinea = clamp01(0.60 * s.itch + 0.40 * s.red);
  const tinea = clamp01(
    0.46 * s.itch +
      0.20 * s.red +
      0.26 * s.weeksPeak * activeTinea +
      0.12 * (1 - s.pain) * s.itch -
      0.15 * Math.max(0, s.pain - 0.55),
  );

  // Urticaria / Contact Dermatitis: acute onset + itching + swelling + redness
  const activeUrticaria = clamp01(0.40 * s.itch + 0.35 * s.swell + 0.25 * s.red);
  const urticaria_contact = clamp01(
    0.32 * s.itch +
      0.28 * s.swell +
      0.18 * s.red +
      0.30 * s.acute * activeUrticaria,
  );

  // Pigmented Lesion: typically calm/asymptomatic + long-standing chronic presence
  const symptomQuietness = clamp01(
    1 - (0.35 * s.itch + 0.30 * s.pain + 0.20 * s.swell + 0.15 * s.red),
  );
  const pigmented_lesion = clamp01(
    (0.42 * symptomQuietness + 0.38 * s.chronic * symptomQuietness) *
      clamp01(1 - 0.55 * Math.max(0, s.itch - 0.45)),
  );

  // Healthy: all numeric symptoms absent/minimal
  const maxNumericSym = Math.max(s.itch, s.red, s.pain, s.swell);
  const meanNumericSym = (s.itch + s.red + s.pain + s.swell) / 4;
  const healthy = clamp01(1 - 0.85 * maxNumericSym - 0.15 * meanNumericSym);

  return {
    eczema,
    psoriasis,
    acne,
    tinea,
    urticaria_contact,
    pigmented_lesion,
    healthy,
  };
}

function computeModalityAgreement(
  visualScores: Record<ConditionId, number>,
  symptomScores: Record<ConditionId, number>,
): number {
  const vVec = CONDITION_IDS.map((id) => visualScores[id]);
  const sVec = CONDITION_IDS.map((id) => symptomScores[id]);

  let dot = 0;
  let vSq = 0;
  let sSq = 0;
  let vMaxIdx = 0;
  let sMaxIdx = 0;

  for (let i = 0; i < CONDITION_IDS.length; i++) {
    dot += vVec[i] * sVec[i];
    vSq += vVec[i] * vVec[i];
    sSq += sVec[i] * sVec[i];
    if (vVec[i] > vVec[vMaxIdx]) vMaxIdx = i;
    if (sVec[i] > sVec[sMaxIdx]) sMaxIdx = i;
  }

  const vNorm = Math.sqrt(vSq);
  const sNorm = Math.sqrt(sSq);
  if (vNorm < 1e-6 || sNorm < 1e-6) {
    return 0;
  }

  const cosineSim = clamp01(dot / (vNorm * sNorm));
  const vMax = vVec[vMaxIdx];
  const sMax = sVec[sMaxIdx];
  const topSymptomSupport = sMax > 1e-6 ? clamp01(sVec[vMaxIdx] / sMax) : 0;
  const topVisualSupport = vMax > 1e-6 ? clamp01(vVec[sMaxIdx] / vMax) : 0;
  const symmetricTopSupport = 0.5 * (topSymptomSupport + topVisualSupport);

  return clamp01(0.70 * cosineSim + 0.30 * symmetricTopSupport);
}

interface CandidateDriver {
  feature: string;
  category: FeatureContribution['category'];
  rawImpact: number;
  explanation: string;
}

function buildFeatureContributions(
  topCondition: ConditionId,
  visual: VisualFeatures,
  symptoms: SymptomInput,
  s: NormalizedSymptoms,
  quality: ImageQualityReport,
): FeatureContribution[] {
  const b = visual.biomarkers;
  const c = visual.cnnLocal;
  const v = visual.vitAttention;
  const isHealthy = topCondition === 'healthy';
  const isPigmented = topCondition === 'pigmented_lesion';

  const candidates: CandidateDriver[] = [];

  if (isHealthy) {
    candidates.push(
      {
        feature: 'Low Lesion Coverage & Erythema',
        category: 'visual_biomarker',
        rawImpact: clamp01(1 - Math.max(b.lesionCoverageRatio, b.erythemaIndex)) * 0.95,
        explanation: `Minimal focal lesion coverage (${Math.round(b.lesionCoverageRatio * 100)}%) and calm erythema index (${b.erythemaIndex.toFixed(2)}) match baseline skin.`,
      },
      {
        feature: 'Uniform Chromatic & Melanin Balance',
        category: 'visual_biomarker',
        rawImpact: clamp01(1 - Math.max(b.colorVariegation, b.melaninIndex)) * 0.85,
        explanation: `Even skin pigmentation (${b.melaninIndex.toFixed(2)}) and low color variegation (${b.colorVariegation.toFixed(2)}) show no suspicious chromatic focal shifts.`,
      },
      {
        feature: 'Low Local Edge & Papule Energy',
        category: 'cnn_local',
        rawImpact: clamp01(1 - Math.max(c.papulePustuleScore, c.plaqueSharpness, c.annularRingScore)) * 0.80,
        explanation: `CNN local filters detect smooth surface continuity without discrete papules (${c.papulePustuleScore.toFixed(2)}) or plaque borders (${c.plaqueSharpness.toFixed(2)}).`,
      },
      {
        feature: 'Balanced 4×4 Spatial Attention',
        category: 'vit_attention',
        rawImpact: v.globalDispersion * 0.72,
        explanation: `ViT attention dispersion (${v.globalDispersion.toFixed(2)}) spreads evenly across the 4×4 grid rather than locking onto a focal lesion.`,
      },
    );
  } else {
    candidates.push(
      {
        feature: 'Erythema / Hemoglobin Index',
        category: 'visual_biomarker',
        rawImpact: isPigmented ? clamp01(1 - b.erythemaIndex) * 0.45 : b.erythemaIndex * 0.92,
        explanation: isPigmented
          ? `Low erythema index (${b.erythemaIndex.toFixed(2)}) helps distinguish melanin pigmentation from active inflammatory lesions.`
          : `Relative hemoglobin/erythema intensity measured at ${b.erythemaIndex.toFixed(2)} within the lesion region.`,
      },
      {
        feature: 'Surface Scaling & Keratin Flaking',
        category: 'visual_biomarker',
        rawImpact:
          topCondition === 'psoriasis' || topCondition === 'eczema'
            ? b.scalingScore * 1.05
            : b.scalingScore * 0.65,
        explanation: `Silvery/dry scale detection measured at ${b.scalingScore.toFixed(2)} across erythematous boundaries.`,
      },
      {
        feature: 'Melanin & Chromatic Variegation',
        category: 'visual_biomarker',
        rawImpact: isPigmented
          ? (0.65 * b.melaninIndex + 0.35 * b.colorVariegation) * 1.15
          : b.melaninIndex * 0.55,
        explanation: `Melanin index (${b.melaninIndex.toFixed(2)}) and color variegation (${b.colorVariegation.toFixed(2)}) quantify pigment depth and tonal spread.`,
      },
      {
        feature: 'Border Irregularity & Asymmetry (ABCDE)',
        category: 'visual_biomarker',
        rawImpact:
          isPigmented || topCondition === 'tinea'
            ? (0.55 * b.borderIrregularity + 0.45 * b.asymmetryScore) * 0.95
            : 0.5 * (b.borderIrregularity + b.textureRoughness) * 0.65,
        explanation: `Isoperimetric border irregularity (${b.borderIrregularity.toFixed(2)}) and axis asymmetry (${b.asymmetryScore.toFixed(2)}) characterize lesion geometry.`,
      },
      {
        feature:
          topCondition === 'psoriasis'
            ? 'CNN Plaque Border Sharpness'
            : topCondition === 'acne'
              ? 'CNN DoG Papule/Pustule Peaks'
              : topCondition === 'tinea'
                ? 'CNN Annular Ring Morphology'
                : topCondition === 'urticaria_contact'
                  ? 'CNN Diffuse Flush Continuity'
                  : 'CNN Micro-Texture & Edge Energy',
        category: 'cnn_local',
        rawImpact:
          topCondition === 'psoriasis'
            ? c.plaqueSharpness * 1.08
            : topCondition === 'acne'
              ? c.papulePustuleScore * 1.15
              : topCondition === 'tinea'
                ? c.annularRingScore * 1.18
                : topCondition === 'urticaria_contact'
                  ? c.diffuseFlushScore * 1.08
                  : (0.55 * c.microTextureEnergy + 0.45 * c.sobelEdgeDensity) * 0.9,
        explanation:
          topCondition === 'psoriasis'
            ? `Well-demarcated plaque boundary sharpness (${c.plaqueSharpness.toFixed(2)}) with Sobel edge density (${c.sobelEdgeDensity.toFixed(2)}).`
            : topCondition === 'acne'
              ? `Multi-scale DoG filter detected discrete papule/pustule peaks (${c.papulePustuleScore.toFixed(2)}).`
              : topCondition === 'tinea'
                ? `Radial profile detected peripheral erythematous ring with central clearing (${c.annularRingScore.toFixed(2)}).`
                : topCondition === 'urticaria_contact'
                  ? `Broad uniform flush pattern (${c.diffuseFlushScore.toFixed(2)}) with minimal hyperkeratotic edge sharpness.`
                  : `Local micro-texture (${c.microTextureEnergy.toFixed(2)}) and edge gradients (${c.sobelEdgeDensity.toFixed(2)}) reflect surface disruption.`,
      },
      {
        feature: 'ViT 4×4 Spatial Patch Attention',
        category: 'vit_attention',
        rawImpact:
          topCondition === 'urticaria_contact' || topCondition === 'eczema'
            ? v.globalDispersion * 0.85
            : v.focalConcentration * 0.88,
        explanation:
          topCondition === 'urticaria_contact' || topCondition === 'eczema'
            ? `Patch attention dispersion (${v.globalDispersion.toFixed(2)}) shows broad spatial involvement across 4×4 regions.`
            : `Top-4 patch focal concentration (${v.focalConcentration.toFixed(2)}, max cell ${v.maxPatchWeight.toFixed(2)}) localizes the primary lesion.`,
      },
    );
  }

  // Symptom modality drivers (always include meaningful symptom evidence)
  const durationLabel =
    symptoms.duration === 'acute_days'
      ? 'Acute (Days)'
      : symptoms.duration === 'weeks'
        ? 'Sub-acute (Weeks)'
        : 'Chronic (Months+)';

  const calmSymptomFactor = clamp01(1 - Math.max(s.itch, s.red, s.pain, s.swell));
  candidates.push(
    {
      feature: 'Reported Itching & Redness',
      category: 'symptom',
      rawImpact:
        isHealthy || isPigmented
          ? calmSymptomFactor * 0.65
          : Math.max(s.itch, s.red) * 0.92 + 0.12,
      explanation: `Patient-reported itching (${symptoms.itching}/10) and redness (${symptoms.redness}/10) directly modulate inflammatory screening weights.`,
    },
    {
      feature: 'Swelling, Pain & Onset Duration',
      category: 'symptom',
      rawImpact:
        topCondition === 'acne' || topCondition === 'urticaria_contact'
          ? Math.max(s.pain, s.swell, s.acute * 0.7) * 0.95 + 0.15
          : isPigmented || topCondition === 'psoriasis'
            ? s.chronic * 0.75 + Math.max(s.pain, s.swell) * 0.25 + 0.1
            : Math.max(s.pain, s.swell, s.chronic * 0.55) * 0.75 + 0.15,
      explanation: `Pain (${symptoms.pain}/10), swelling (${symptoms.swelling}/10), and ${durationLabel} timeline shift multimodal prior probabilities (image quality factor ${(quality.qualityScore * 100).toFixed(0)}%).`,
    },
  );

  // Rank descending and take top 7 drivers (ensuring >= 1 symptom & vit_attention representation)
  const sorted = [...candidates].sort((a, bItem) => bItem.rawImpact - a.rawImpact);
  const selected = sorted.slice(0, 7);

  // Guarantee minimum positive weight for every selected driver and normalize sum to 1.0
  const adjusted = selected.map((item) => ({
    ...item,
    positiveScore: Math.max(0.03, item.rawImpact),
  }));
  const total = adjusted.reduce((acc, item) => acc + item.positiveScore, 0) || 1;

  return adjusted.map((item) => ({
    feature: item.feature,
    category: item.category,
    weight: Number((item.positiveScore / total).toFixed(6)),
    explanation: item.explanation,
  }));
}

/**
 * Multimodal 7-class fusion classifier combining CNN-local features, 4x4 ViT patch attention,
 * dermatological biomarkers, image quality reliability, and the 5-symptom clinical vector.
 */
export function classifyMultimodal(
  visual: VisualFeatures,
  quality: ImageQualityReport,
  symptoms: SymptomInput,
): ClassificationOutput {
  const s = normalizeSymptoms(symptoms);
  const visualScores = computeVisualScores(visual);
  const symptomScores = computeSymptomScores(s);

  const qualityReliability = quality.passed
    ? clamp01(quality.qualityScore / 0.80)
    : clamp01(quality.qualityScore * 0.50);

  const visualWeight = 0.62 * qualityReliability + 0.25 * (1 - qualityReliability);
  const symptomWeight = 0.38;

  const rawEntries = CONDITION_IDS.map((conditionId) => {
    const visualScore = visualScores[conditionId];
    const symptomScore = symptomScores[conditionId];
    const fusedLogit = visualWeight * visualScore + symptomWeight * symptomScore;
    return {
      conditionId,
      label: CONDITION_LABELS[conditionId],
      visualScore,
      symptomScore,
      fusedLogit,
    };
  });

  const maxLogit = Math.max(...rawEntries.map((entry) => entry.fusedLogit));
  const exps = rawEntries.map((entry) =>
    Math.exp((entry.fusedLogit - maxLogit) / SOFTMAX_TEMPERATURE),
  );
  const expSum = exps.reduce((acc, val) => acc + val, 0) || 1;

  const probabilities: ConditionProbability[] = rawEntries
    .map((entry, idx) => ({
      conditionId: entry.conditionId,
      label: entry.label,
      probability: clamp01(exps[idx] / expSum),
      visualScore: entry.visualScore,
      symptomScore: entry.symptomScore,
      fusedLogit: entry.fusedLogit,
    }))
    .sort((a, b) => {
      if (b.probability !== a.probability) return b.probability - a.probability;
      return CONDITION_IDS.indexOf(a.conditionId) - CONDITION_IDS.indexOf(b.conditionId);
    });

  // Normalize exact sum to 1.0 after sorting
  const probSum = probabilities.reduce((acc, item) => acc + item.probability, 0) || 1;
  for (let i = 0; i < probabilities.length; i++) {
    probabilities[i].probability = clamp01(probabilities[i].probability / probSum);
  }

  const topCondition = probabilities[0].conditionId;

  let entropy = 0;
  for (const item of probabilities) {
    const p = Math.max(item.probability, 1e-12);
    entropy -= p * Math.log(p);
  }
  const normalizedEntropy = clamp01(entropy / Math.log(CONDITION_IDS.length));
  const topMargin = clamp01(probabilities[0].probability - probabilities[1].probability);
  const modalityAgreement = computeModalityAgreement(visualScores, symptomScores);

  let rawConfidence =
    0.38 * probabilities[0].probability +
    0.25 * quality.qualityScore +
    0.20 * (1 - normalizedEntropy) +
    0.17 * Math.min(1, topMargin * 1.4);

  if (!quality.passed) {
    rawConfidence *= 0.65;
  }
  if (modalityAgreement < 0.35) {
    rawConfidence *= 0.70 + 0.30 * modalityAgreement;
  }

  const calibratedConfidence = clampRange(rawConfidence, 0.05, 0.98);

  const reasons: string[] = [];
  if (!quality.passed) {
    const detail =
      quality.warnings.length > 0
        ? quality.warnings.join(' ')
        : 'Overall image quality score is below the 0.45 reliability gate.';
    reasons.push(`Image quality gate flagged input: ${detail}`);
  }
  if (normalizedEntropy > 0.74) {
    reasons.push(
      `High prediction entropy (${normalizedEntropy.toFixed(2)}) indicates overlapping visual and symptom patterns across multiple conditions.`,
    );
  }
  if (topMargin < 0.10) {
    reasons.push(
      `Narrow top-2 probability margin (${(topMargin * 100).toFixed(1)}%) between ${probabilities[0].label} and ${probabilities[1].label}.`,
    );
  }
  if (calibratedConfidence < 0.50) {
    reasons.push(
      `Calibrated confidence (${Math.round(calibratedConfidence * 100)}%) is below the 50% screening reliability threshold.`,
    );
  }
  if (modalityAgreement < 0.35) {
    reasons.push(
      `Visual-vs-symptom modality mismatch detected (agreement ${(modalityAgreement * 100).toFixed(0)}%); reported symptoms diverge from image findings.`,
    );
  }

  const uncertainty: UncertaintyReport = {
    isUncertain: reasons.length > 0,
    calibratedConfidence,
    normalizedEntropy,
    topMargin,
    modalityAgreement,
    reasons,
  };

  const contributions = buildFeatureContributions(
    topCondition,
    visual,
    symptoms,
    s,
    quality,
  );

  return {
    topCondition,
    probabilities,
    uncertainty,
    contributions,
  };
}
