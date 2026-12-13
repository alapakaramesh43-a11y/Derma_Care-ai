export type ConditionId =
  | 'eczema'
  | 'psoriasis'
  | 'acne'
  | 'tinea'
  | 'urticaria_contact'
  | 'pigmented_lesion'
  | 'healthy';

export type SymptomDuration = 'acute_days' | 'weeks' | 'chronic_months';

export interface SymptomInput {
  itching: number;
  redness: number;
  pain: number;
  swelling: number;
  duration: SymptomDuration;
}

export interface ImageQualityReport {
  passed: boolean;
  qualityScore: number;
  sharpness: number;
  brightness: number;
  contrast: number;
  skinCoverage: number;
  warnings: string[];
}

export interface DermatologicalBiomarkers {
  erythemaIndex: number;
  melaninIndex: number;
  colorVariegation: number;
  borderIrregularity: number;
  asymmetryScore: number;
  textureRoughness: number;
  scalingScore: number;
  lesionCoverageRatio: number;
}

export interface CnnLocalFeatures {
  sobelEdgeDensity: number;
  microTextureEnergy: number;
  papulePustuleScore: number;
  annularRingScore: number;
  plaqueSharpness: number;
  diffuseFlushScore: number;
}

export interface PatchAttentionCell {
  row: number;
  col: number;
  weight: number;
  erythema: number;
  pigmentation: number;
  texture: number;
  lesionFraction: number;
  dominantSignal: string;
}

export interface VitPatchAttention {
  gridSize: 4;
  cells: PatchAttentionCell[];
  grid: number[][];
  focalConcentration: number;
  globalDispersion: number;
  maxPatchWeight: number;
}

export interface VisualFeatures {
  biomarkers: DermatologicalBiomarkers;
  cnnLocal: CnnLocalFeatures;
  vitAttention: VitPatchAttention;
}

export interface ConditionProbability {
  conditionId: ConditionId;
  label: string;
  probability: number;
  visualScore: number;
  symptomScore: number;
  fusedLogit: number;
}

export interface FeatureContribution {
  feature: string;
  category: 'visual_biomarker' | 'cnn_local' | 'vit_attention' | 'symptom';
  weight: number;
  explanation: string;
}

export interface UncertaintyReport {
  isUncertain: boolean;
  calibratedConfidence: number;
  normalizedEntropy: number;
  topMargin: number;
  modalityAgreement: number;
  reasons: string[];
}

export type TriageUrgency = 'routine' | 'recommended_visit' | 'prompt_evaluation';

export interface CareRecommendations {
  amRoutine: string[];
  pmRoutine: string[];
  safeActives: string[];
  ingredientsToAvoid: string[];
  nutritionFoods: string[];
  micronutrients: string[];
  hydrationGuidance: string;
  triggersToLimit: string[];
  symptomAdaptations: string[];
}

export interface TriageGuidance {
  urgency: TriageUrgency;
  headline: string;
  rationale: string;
  redFlags: string[];
  recommendedAction: string;
}

export interface IeeeGapRow {
  aspect: string;
  basePaperLimitation: string;
  platformExtension: string;
}

export interface IeeeBasePaperComparison {
  basePaperTitle: string;
  basePaperAuthors: string;
  venue: string;
  doi: string;
  gapsAddressed: IeeeGapRow[];
}

export interface ConditionInfo {
  id: ConditionId;
  label: string;
  summary: string;
  typicalBiomarkers: string[];
  typicalSymptoms: string[];
}

export interface ScreeningResult {
  condition: ConditionId;
  conditionLabel: string;
  probabilities: ConditionProbability[];
  quality: ImageQualityReport;
  visualFeatures: VisualFeatures;
  symptoms: SymptomInput;
  uncertainty: UncertaintyReport;
  contributions: FeatureContribution[];
  recommendations: CareRecommendations;
  triage: TriageGuidance;
  disclaimer: string;
  ieeeComparison: IeeeBasePaperComparison;
  preprocessedPreviewBase64?: string;
  processedDimensions: {
    width: 224;
    height: 224;
  };
}

export interface ScreeningRequest {
  imageBase64: string;
  symptoms: SymptomInput;
}

export type SampleQualityExpectation = 'clear' | 'low_quality';

export interface ClinicalSample {
  id: string;
  title: string;
  description: string;
  expectedCondition: ConditionId | null;
  qualityExpectation: SampleQualityExpectation;
  suggestedSymptoms: SymptomInput;
  mimeType: 'image/png';
  width: 224;
  height: 224;
  dataUrl: string;
}

export interface HealthResponse {
  status: 'ok';
  service: string;
  version: string;
  model: string;
  ieeeReference: string;
  conditionCount: number;
  timestamp: string;
}

export interface ConditionsResponse {
  conditions: ConditionInfo[];
  ieeeComparison: IeeeBasePaperComparison;
  disclaimer: string;
}

export interface SamplesResponse {
  samples: ClinicalSample[];
}

export interface ApiErrorResponse {
  error: string;
  code: string;
  message: string;
  details?: unknown;
}
