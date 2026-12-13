import {
  CONDITION_LABELS,
  MEDICAL_DISCLAIMER,
  ScreeningResultSchema,
  SymptomInputSchema,
} from '../../shared/schemas';
import type { ScreeningResult } from '../../shared/types';
import { classifyMultimodal } from './classifier';
import { decodeImageBuffer } from './imageDecoder';
import { preprocessTo224, TARGET_SIZE } from './preprocess';
import { assessImageQuality } from './qualityGate';
import { buildRecommendations, IEEE_2026_COMPARISON } from './recommendations';
import { extractVisualFeatures } from './visualFeatures';

/**
 * Runs the complete end-to-end multimodal skin screening pipeline from a raw PNG/JPEG
 * image buffer and untrusted symptom payload into a Zod-validated ScreeningResult.
 */
export function runScreeningPipeline(
  imageBuffer: Buffer,
  rawSymptoms: unknown,
): ScreeningResult {
  const symptoms = SymptomInputSchema.parse(rawSymptoms);

  const decoded = decodeImageBuffer(imageBuffer);
  const preprocessed = preprocessTo224(decoded);
  const quality = assessImageQuality(preprocessed);
  const visualFeatures = extractVisualFeatures(preprocessed);

  const classification = classifyMultimodal(visualFeatures, quality, symptoms);
  const { recommendations, triage } = buildRecommendations(
    classification.topCondition,
    symptoms,
    visualFeatures,
    classification.uncertainty,
  );

  const result: ScreeningResult = {
    condition: classification.topCondition,
    conditionLabel: CONDITION_LABELS[classification.topCondition],
    probabilities: classification.probabilities,
    quality,
    visualFeatures,
    symptoms,
    uncertainty: classification.uncertainty,
    contributions: classification.contributions,
    recommendations,
    triage,
    disclaimer: MEDICAL_DISCLAIMER,
    ieeeComparison: IEEE_2026_COMPARISON,
    preprocessedPreviewBase64: preprocessed.pngBase64,
    processedDimensions: {
      width: TARGET_SIZE,
      height: TARGET_SIZE,
    },
  };

  return ScreeningResultSchema.parse(result);
}
