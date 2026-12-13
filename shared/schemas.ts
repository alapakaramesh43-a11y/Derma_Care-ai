import { z } from 'zod';
import type {
  ApiErrorResponse,
  CareRecommendations,
  ClinicalSample,
  CnnLocalFeatures,
  ConditionId,
  ConditionInfo,
  ConditionProbability,
  ConditionsResponse,
  DermatologicalBiomarkers,
  FeatureContribution,
  HealthResponse,
  IeeeBasePaperComparison,
  IeeeGapRow,
  ImageQualityReport,
  PatchAttentionCell,
  SampleQualityExpectation,
  SamplesResponse,
  ScreeningRequest,
  ScreeningResult,
  SymptomDuration,
  SymptomInput,
  TriageGuidance,
  TriageUrgency,
  UncertaintyReport,
  VisualFeatures,
  VitPatchAttention,
} from './types';

export const CONDITION_IDS = [
  'eczema',
  'psoriasis',
  'acne',
  'tinea',
  'urticaria_contact',
  'pigmented_lesion',
  'healthy',
] as const satisfies readonly ConditionId[];

export const SYMPTOM_DURATIONS = [
  'acute_days',
  'weeks',
  'chronic_months',
] as const satisfies readonly SymptomDuration[];

export const TRIAGE_URGENCIES = [
  'routine',
  'recommended_visit',
  'prompt_evaluation',
] as const satisfies readonly TriageUrgency[];

export const CONDITION_LABELS: Record<ConditionId, string> = {
  eczema: 'Eczema (Atopic Dermatitis)',
  psoriasis: 'Psoriasis (Plaque Variant)',
  acne: 'Acne Vulgaris',
  tinea: 'Tinea / Superficial Fungal Infection',
  urticaria_contact: 'Contact Dermatitis / Urticaria',
  pigmented_lesion: 'Pigmented Lesion (ABCDE Screen)',
  healthy: 'Healthy / Low-Concern Skin',
};

export const MEDICAL_DISCLAIMER =
  'Preliminary Educational Screening Only: This AI platform is designed for preliminary educational skin-health screening and general skin-care/nutrition guidance. It is not a clinical diagnosis, biopsy replacement, or prescription tool. Always consult a board-certified dermatologist or qualified healthcare professional for definitive diagnosis and treatment.';

export const ConditionIdSchema = z.enum(CONDITION_IDS);
export const SymptomDurationSchema = z.enum(SYMPTOM_DURATIONS);
export const TriageUrgencySchema = z.enum(TRIAGE_URGENCIES);

const unitInterval = z.number().finite().min(0).max(1);
const symptomScale = z.number().finite().min(0).max(10);

export const SymptomInputSchema: z.ZodType<SymptomInput> = z.object({
  itching: symptomScale,
  redness: symptomScale,
  pain: symptomScale,
  swelling: symptomScale,
  duration: SymptomDurationSchema,
});

export const ImageQualityReportSchema: z.ZodType<ImageQualityReport> = z.object({
  passed: z.boolean(),
  qualityScore: unitInterval,
  sharpness: unitInterval,
  brightness: unitInterval,
  contrast: unitInterval,
  skinCoverage: unitInterval,
  warnings: z.array(z.string()),
});

export const DermatologicalBiomarkersSchema: z.ZodType<DermatologicalBiomarkers> = z.object({
  erythemaIndex: unitInterval,
  melaninIndex: unitInterval,
  colorVariegation: unitInterval,
  borderIrregularity: unitInterval,
  asymmetryScore: unitInterval,
  textureRoughness: unitInterval,
  scalingScore: unitInterval,
  lesionCoverageRatio: unitInterval,
});

export const CnnLocalFeaturesSchema: z.ZodType<CnnLocalFeatures> = z.object({
  sobelEdgeDensity: unitInterval,
  microTextureEnergy: unitInterval,
  papulePustuleScore: unitInterval,
  annularRingScore: unitInterval,
  plaqueSharpness: unitInterval,
  diffuseFlushScore: unitInterval,
});

export const PatchAttentionCellSchema: z.ZodType<PatchAttentionCell> = z.object({
  row: z.number().int().min(0).max(3),
  col: z.number().int().min(0).max(3),
  weight: unitInterval,
  erythema: unitInterval,
  pigmentation: unitInterval,
  texture: unitInterval,
  lesionFraction: unitInterval,
  dominantSignal: z.string().min(1),
});

export const VitPatchAttentionSchema: z.ZodType<VitPatchAttention> = z
  .object({
    gridSize: z.literal(4),
    cells: z.array(PatchAttentionCellSchema).length(16),
    grid: z.array(z.array(unitInterval).length(4)).length(4),
    focalConcentration: unitInterval,
    globalDispersion: unitInterval,
    maxPatchWeight: unitInterval,
  })
  .superRefine((val, ctx) => {
    const seen = new Set<string>();
    for (const cell of val.cells) {
      const key = `${cell.row},${cell.col}`;
      if (seen.has(key)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Duplicate patch attention coordinate (${cell.row}, ${cell.col})`,
          path: ['cells'],
        });
      }
      seen.add(key);
    }
    if (seen.size !== 16) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Patch attention cells must cover all 16 coordinates of the 4x4 grid',
        path: ['cells'],
      });
    }
  });

export const VisualFeaturesSchema: z.ZodType<VisualFeatures> = z.object({
  biomarkers: DermatologicalBiomarkersSchema,
  cnnLocal: CnnLocalFeaturesSchema,
  vitAttention: VitPatchAttentionSchema,
});

export const ConditionProbabilitySchema: z.ZodType<ConditionProbability> = z.object({
  conditionId: ConditionIdSchema,
  label: z.string().min(1),
  probability: unitInterval,
  visualScore: z.number().finite(),
  symptomScore: z.number().finite(),
  fusedLogit: z.number().finite(),
});

export const FeatureContributionSchema: z.ZodType<FeatureContribution> = z.object({
  feature: z.string().min(1),
  category: z.enum(['visual_biomarker', 'cnn_local', 'vit_attention', 'symptom']),
  weight: z.number().finite(),
  explanation: z.string().min(1),
});

export const UncertaintyReportSchema: z.ZodType<UncertaintyReport> = z.object({
  isUncertain: z.boolean(),
  calibratedConfidence: unitInterval,
  normalizedEntropy: unitInterval,
  topMargin: unitInterval,
  modalityAgreement: unitInterval,
  reasons: z.array(z.string()),
});

export const CareRecommendationsSchema: z.ZodType<CareRecommendations> = z.object({
  amRoutine: z.array(z.string().min(1)),
  pmRoutine: z.array(z.string().min(1)),
  safeActives: z.array(z.string().min(1)),
  ingredientsToAvoid: z.array(z.string().min(1)),
  nutritionFoods: z.array(z.string().min(1)),
  micronutrients: z.array(z.string().min(1)),
  hydrationGuidance: z.string().min(1),
  triggersToLimit: z.array(z.string().min(1)),
  symptomAdaptations: z.array(z.string().min(1)),
});

export const TriageGuidanceSchema: z.ZodType<TriageGuidance> = z.object({
  urgency: TriageUrgencySchema,
  headline: z.string().min(1),
  rationale: z.string().min(1),
  redFlags: z.array(z.string().min(1)),
  recommendedAction: z.string().min(1),
});

export const IeeeGapRowSchema: z.ZodType<IeeeGapRow> = z.object({
  aspect: z.string().min(1),
  basePaperLimitation: z.string().min(1),
  platformExtension: z.string().min(1),
});

export const IeeeBasePaperComparisonSchema: z.ZodType<IeeeBasePaperComparison> = z.object({
  basePaperTitle: z.string().min(1),
  basePaperAuthors: z.string().min(1),
  venue: z.string().min(1),
  doi: z.string().min(1),
  gapsAddressed: z.array(IeeeGapRowSchema).min(1),
});

export const ConditionInfoSchema: z.ZodType<ConditionInfo> = z.object({
  id: ConditionIdSchema,
  label: z.string().min(1),
  summary: z.string().min(1),
  typicalBiomarkers: z.array(z.string().min(1)),
  typicalSymptoms: z.array(z.string().min(1)),
});

export const ScreeningResultSchema: z.ZodType<ScreeningResult> = z.object({
  condition: ConditionIdSchema,
  conditionLabel: z.string().min(1),
  probabilities: z.array(ConditionProbabilitySchema).length(CONDITION_IDS.length),
  quality: ImageQualityReportSchema,
  visualFeatures: VisualFeaturesSchema,
  symptoms: SymptomInputSchema,
  uncertainty: UncertaintyReportSchema,
  contributions: z.array(FeatureContributionSchema).min(1),
  recommendations: CareRecommendationsSchema,
  triage: TriageGuidanceSchema,
  disclaimer: z.string().min(30),
  ieeeComparison: IeeeBasePaperComparisonSchema,
  preprocessedPreviewBase64: z.string().min(1).optional(),
  processedDimensions: z.object({
    width: z.literal(224),
    height: z.literal(224),
  }),
});

export const ScreeningRequestSchema: z.ZodType<ScreeningRequest> = z.object({
  imageBase64: z.string().trim().min(1, 'imageBase64 is required'),
  symptoms: SymptomInputSchema,
});

export const SampleQualityExpectationSchema: z.ZodType<SampleQualityExpectation> = z.enum([
  'clear',
  'low_quality',
]);

export const ClinicalSampleSchema: z.ZodType<ClinicalSample> = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  description: z.string().min(1),
  expectedCondition: ConditionIdSchema.nullable(),
  qualityExpectation: SampleQualityExpectationSchema,
  suggestedSymptoms: SymptomInputSchema,
  mimeType: z.literal('image/png'),
  width: z.literal(224),
  height: z.literal(224),
  dataUrl: z.string().startsWith('data:image/png;base64,'),
});

export const HealthResponseSchema: z.ZodType<HealthResponse> = z.object({
  status: z.literal('ok'),
  service: z.string().min(1),
  version: z.string().min(1),
  model: z.string().min(1),
  ieeeReference: z.string().min(1),
  conditionCount: z.number().int().positive(),
  timestamp: z.string().min(1),
});

export const ConditionsResponseSchema: z.ZodType<ConditionsResponse> = z.object({
  conditions: z.array(ConditionInfoSchema).length(CONDITION_IDS.length),
  ieeeComparison: IeeeBasePaperComparisonSchema,
  disclaimer: z.string().min(30),
});

export const SamplesResponseSchema: z.ZodType<SamplesResponse> = z.object({
  samples: z.array(ClinicalSampleSchema),
});

export const ApiErrorResponseSchema: z.ZodType<ApiErrorResponse> = z.object({
  error: z.string().min(1),
  code: z.string().min(1),
  message: z.string().min(1),
  details: z.unknown().optional(),
});
