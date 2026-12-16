// server/app.ts
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import cors from "cors";
import express from "express";
import multer from "multer";
import { ZodError } from "zod";

// shared/schemas.ts
import { z } from "zod";
var CONDITION_IDS = [
  "eczema",
  "psoriasis",
  "acne",
  "tinea",
  "urticaria_contact",
  "pigmented_lesion",
  "healthy"
];
var SYMPTOM_DURATIONS = [
  "acute_days",
  "weeks",
  "chronic_months"
];
var TRIAGE_URGENCIES = [
  "routine",
  "recommended_visit",
  "prompt_evaluation"
];
var CONDITION_LABELS = {
  eczema: "Eczema (Atopic Dermatitis)",
  psoriasis: "Psoriasis (Plaque Variant)",
  acne: "Acne Vulgaris",
  tinea: "Tinea / Superficial Fungal Infection",
  urticaria_contact: "Contact Dermatitis / Urticaria",
  pigmented_lesion: "Pigmented Lesion (ABCDE Screen)",
  healthy: "Healthy / Low-Concern Skin"
};
var MEDICAL_DISCLAIMER = "Preliminary Educational Screening Only: This AI platform is designed for preliminary educational skin-health screening and general skin-care/nutrition guidance. It is not a clinical diagnosis, biopsy replacement, or prescription tool. Always consult a board-certified dermatologist or qualified healthcare professional for definitive diagnosis and treatment.";
var ConditionIdSchema = z.enum(CONDITION_IDS);
var SymptomDurationSchema = z.enum(SYMPTOM_DURATIONS);
var TriageUrgencySchema = z.enum(TRIAGE_URGENCIES);
var unitInterval = z.number().finite().min(0).max(1);
var symptomScale = z.number().finite().min(0).max(10);
var SymptomInputSchema = z.object({
  itching: symptomScale,
  redness: symptomScale,
  pain: symptomScale,
  swelling: symptomScale,
  duration: SymptomDurationSchema
});
var ImageQualityReportSchema = z.object({
  passed: z.boolean(),
  qualityScore: unitInterval,
  sharpness: unitInterval,
  brightness: unitInterval,
  contrast: unitInterval,
  skinCoverage: unitInterval,
  warnings: z.array(z.string())
});
var DermatologicalBiomarkersSchema = z.object({
  erythemaIndex: unitInterval,
  melaninIndex: unitInterval,
  colorVariegation: unitInterval,
  borderIrregularity: unitInterval,
  asymmetryScore: unitInterval,
  textureRoughness: unitInterval,
  scalingScore: unitInterval,
  lesionCoverageRatio: unitInterval
});
var CnnLocalFeaturesSchema = z.object({
  sobelEdgeDensity: unitInterval,
  microTextureEnergy: unitInterval,
  papulePustuleScore: unitInterval,
  annularRingScore: unitInterval,
  plaqueSharpness: unitInterval,
  diffuseFlushScore: unitInterval
});
var PatchAttentionCellSchema = z.object({
  row: z.number().int().min(0).max(3),
  col: z.number().int().min(0).max(3),
  weight: unitInterval,
  erythema: unitInterval,
  pigmentation: unitInterval,
  texture: unitInterval,
  lesionFraction: unitInterval,
  dominantSignal: z.string().min(1)
});
var VitPatchAttentionSchema = z.object({
  gridSize: z.literal(4),
  cells: z.array(PatchAttentionCellSchema).length(16),
  grid: z.array(z.array(unitInterval).length(4)).length(4),
  focalConcentration: unitInterval,
  globalDispersion: unitInterval,
  maxPatchWeight: unitInterval
}).superRefine((val, ctx) => {
  const seen = /* @__PURE__ */ new Set();
  for (const cell of val.cells) {
    const key = `${cell.row},${cell.col}`;
    if (seen.has(key)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Duplicate patch attention coordinate (${cell.row}, ${cell.col})`,
        path: ["cells"]
      });
    }
    seen.add(key);
  }
  if (seen.size !== 16) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Patch attention cells must cover all 16 coordinates of the 4x4 grid",
      path: ["cells"]
    });
  }
});
var VisualFeaturesSchema = z.object({
  biomarkers: DermatologicalBiomarkersSchema,
  cnnLocal: CnnLocalFeaturesSchema,
  vitAttention: VitPatchAttentionSchema
});
var ConditionProbabilitySchema = z.object({
  conditionId: ConditionIdSchema,
  label: z.string().min(1),
  probability: unitInterval,
  visualScore: z.number().finite(),
  symptomScore: z.number().finite(),
  fusedLogit: z.number().finite()
});
var FeatureContributionSchema = z.object({
  feature: z.string().min(1),
  category: z.enum(["visual_biomarker", "cnn_local", "vit_attention", "symptom"]),
  weight: z.number().finite(),
  explanation: z.string().min(1)
});
var UncertaintyReportSchema = z.object({
  isUncertain: z.boolean(),
  calibratedConfidence: unitInterval,
  normalizedEntropy: unitInterval,
  topMargin: unitInterval,
  modalityAgreement: unitInterval,
  reasons: z.array(z.string())
});
var CareRecommendationsSchema = z.object({
  amRoutine: z.array(z.string().min(1)),
  pmRoutine: z.array(z.string().min(1)),
  safeActives: z.array(z.string().min(1)),
  ingredientsToAvoid: z.array(z.string().min(1)),
  nutritionFoods: z.array(z.string().min(1)),
  micronutrients: z.array(z.string().min(1)),
  hydrationGuidance: z.string().min(1),
  triggersToLimit: z.array(z.string().min(1)),
  symptomAdaptations: z.array(z.string().min(1))
});
var TriageGuidanceSchema = z.object({
  urgency: TriageUrgencySchema,
  headline: z.string().min(1),
  rationale: z.string().min(1),
  redFlags: z.array(z.string().min(1)),
  recommendedAction: z.string().min(1)
});
var IeeeGapRowSchema = z.object({
  aspect: z.string().min(1),
  basePaperLimitation: z.string().min(1),
  platformExtension: z.string().min(1)
});
var IeeeBasePaperComparisonSchema = z.object({
  basePaperTitle: z.string().min(1),
  basePaperAuthors: z.string().min(1),
  venue: z.string().min(1),
  doi: z.string().min(1),
  gapsAddressed: z.array(IeeeGapRowSchema).min(1)
});
var ConditionInfoSchema = z.object({
  id: ConditionIdSchema,
  label: z.string().min(1),
  summary: z.string().min(1),
  typicalBiomarkers: z.array(z.string().min(1)),
  typicalSymptoms: z.array(z.string().min(1))
});
var ScreeningResultSchema = z.object({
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
    height: z.literal(224)
  })
});
var ScreeningRequestSchema = z.object({
  imageBase64: z.string().trim().min(1, "imageBase64 is required"),
  symptoms: SymptomInputSchema
});
var SampleQualityExpectationSchema = z.enum([
  "clear",
  "low_quality"
]);
var ClinicalSampleSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  description: z.string().min(1),
  expectedCondition: ConditionIdSchema.nullable(),
  qualityExpectation: SampleQualityExpectationSchema,
  suggestedSymptoms: SymptomInputSchema,
  mimeType: z.literal("image/png"),
  width: z.literal(224),
  height: z.literal(224),
  dataUrl: z.string().startsWith("data:image/png;base64,")
});
var HealthResponseSchema = z.object({
  status: z.literal("ok"),
  service: z.string().min(1),
  version: z.string().min(1),
  model: z.string().min(1),
  ieeeReference: z.string().min(1),
  conditionCount: z.number().int().positive(),
  timestamp: z.string().min(1)
});
var ConditionsResponseSchema = z.object({
  conditions: z.array(ConditionInfoSchema).length(CONDITION_IDS.length),
  ieeeComparison: IeeeBasePaperComparisonSchema,
  disclaimer: z.string().min(30)
});
var SamplesResponseSchema = z.object({
  samples: z.array(ClinicalSampleSchema)
});
var ApiErrorResponseSchema = z.object({
  error: z.string().min(1),
  code: z.string().min(1),
  message: z.string().min(1),
  details: z.unknown().optional()
});

// server/engine/imageDecoder.ts
import { PNG } from "pngjs";
import jpeg from "jpeg-js";
var ImageDecodeError = class extends Error {
  code;
  constructor(code, message) {
    super(message);
    this.name = "ImageDecodeError";
    this.code = code;
  }
};
var MIN_DIMENSION = 16;
var MAX_DIMENSION = 8192;
var MAX_PIXEL_COUNT = 25e6;
function isPngMagic(buffer) {
  return buffer[0] === 137 && buffer[1] === 80 && buffer[2] === 78 && buffer[3] === 71;
}
function isJpegMagic(buffer) {
  return buffer[0] === 255 && buffer[1] === 216 && buffer[2] === 255;
}
function isWebpMagic(buffer) {
  return buffer[0] === 82 && buffer[1] === 73 && buffer[2] === 70 && buffer[3] === 70 && buffer[8] === 87 && buffer[9] === 69 && buffer[10] === 66 && buffer[11] === 80;
}
function validateDimensions(width, height) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < MIN_DIMENSION || height < MIN_DIMENSION || width > MAX_DIMENSION || height > MAX_DIMENSION || width * height > MAX_PIXEL_COUNT) {
    throw new ImageDecodeError(
      "INVALID_DIMENSIONS",
      `Image dimensions ${width}x${height} are outside allowed bounds (${MIN_DIMENSION}-${MAX_DIMENSION}px, max ${MAX_PIXEL_COUNT} pixels).`
    );
  }
}
function toExactUint8Array(data, width, height) {
  const expectedLength = width * height * 4;
  if (data.length !== expectedLength) {
    throw new ImageDecodeError(
      "CORRUPT_IMAGE",
      `Decoded pixel buffer length (${data.length}) does not match RGBA dimensions ${width}x${height} (${expectedLength}).`
    );
  }
  return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
}
function decodeImageBuffer(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new ImageDecodeError("EMPTY_BUFFER", "Image buffer is empty or missing.");
  }
  if (buffer.length < 12) {
    throw new ImageDecodeError(
      "CORRUPT_IMAGE",
      "Image buffer is too short (< 12 bytes) to contain a valid image header."
    );
  }
  if (isWebpMagic(buffer)) {
    throw new ImageDecodeError(
      "UNSUPPORTED_FORMAT",
      "WebP container detected: server decodes PNG/JPEG buffers; client must convert WebP to PNG/JPEG via canvas prior to upload."
    );
  }
  if (isPngMagic(buffer)) {
    if (buffer.length < 24 || buffer.subarray(12, 16).toString("ascii") !== "IHDR") {
      throw new ImageDecodeError(
        "CORRUPT_IMAGE",
        "PNG buffer is truncated or missing a valid IHDR header chunk."
      );
    }
    const headerWidth = buffer.readUInt32BE(16);
    const headerHeight = buffer.readUInt32BE(20);
    validateDimensions(headerWidth, headerHeight);
    let decoded;
    try {
      decoded = PNG.sync.read(buffer);
    } catch (err) {
      const reason = err instanceof Error ? err.message : "Unknown PNG parse error";
      throw new ImageDecodeError("CORRUPT_IMAGE", `Failed to decode PNG image: ${reason}`);
    }
    validateDimensions(decoded.width, decoded.height);
    const rgba = toExactUint8Array(decoded.data, decoded.width, decoded.height);
    return {
      width: decoded.width,
      height: decoded.height,
      rgba,
      format: "png"
    };
  }
  if (isJpegMagic(buffer)) {
    let decoded;
    try {
      decoded = jpeg.decode(buffer, {
        useTArray: true,
        formatAsRGBA: true,
        maxResolutionInMP: 30
      });
    } catch (err) {
      const reason = err instanceof Error ? err.message : "Unknown JPEG parse error";
      if (reason.toLowerCase().includes("resolution") || reason.toLowerCase().includes("dimension")) {
        throw new ImageDecodeError("INVALID_DIMENSIONS", `JPEG dimensions exceed limit: ${reason}`);
      }
      throw new ImageDecodeError("CORRUPT_IMAGE", `Failed to decode JPEG image: ${reason}`);
    }
    validateDimensions(decoded.width, decoded.height);
    const rgba = toExactUint8Array(decoded.data, decoded.width, decoded.height);
    return {
      width: decoded.width,
      height: decoded.height,
      rgba,
      format: "jpeg"
    };
  }
  throw new ImageDecodeError(
    "UNSUPPORTED_FORMAT",
    "Unsupported image magic bytes. Please upload a valid PNG or JPEG image."
  );
}

// server/engine/recommendations.ts
var IEEE_2026_COMPARISON = {
  basePaperTitle: "Skin Disease Detection using a Hybrid CNN and Vision Transformer Model",
  basePaperAuthors: "Namasivayam et al.",
  venue: "IEEE International Conference on Computing Methodologies and Communication (ICCMC 2026)",
  doi: "10.1109/ICCMC69250.2026.11625204",
  gapsAddressed: [
    {
      aspect: "Input Modality",
      basePaperLimitation: "Image-only CNN+ViT classification without patient symptom context.",
      platformExtension: "Multimodal fusion combining 224\xD7224 computer vision features with a 5-symptom clinical vector (itching, redness, pain, swelling, duration)."
    },
    {
      aspect: "Model Explainability",
      basePaperLimitation: "Black-box softmax predictions without clinical biomarker rationale.",
      platformExtension: "Explainable dermatological biomarkers (erythema, melanin, scaling, border, asymmetry), 4\xD74 ViT spatial patch attention heatmap, and ranked feature contributions."
    },
    {
      aspect: "Uncertainty & Image Quality",
      basePaperLimitation: "Uncalibrated overconfident outputs even on blurry, dark, or ambiguous inputs.",
      platformExtension: "Pre-screening image quality gate (sharpness, lighting, skin coverage), normalized Shannon entropy, top-2 margin, and visual-vs-symptom modality agreement flagging."
    },
    {
      aspect: "Actionable Care & Triage",
      basePaperLimitation: "Outputs a raw disease class label with no follow-up skin-care or safety guidance.",
      platformExtension: "Condition- and symptom-adapted AM/PM skin-care routines, evidence-informed nutrition guidance, red-flag alerts, and urgency-tiered dermatologist triage."
    },
    {
      aspect: "Clinical Safety & Workflow",
      basePaperLimitation: "Isolated academic experiment without preliminary-screening safeguards.",
      platformExtension: "Prominent preliminary educational screening disclaimer and an accessible full-stack browser + REST API workflow."
    }
  ]
};
var CONDITION_DETAILS = {
  eczema: {
    summary: "Inflammatory barrier-dysfunction pattern characterized by dry, itchy, erythematous patches with variable micro-scaling and ill-defined borders.",
    typicalBiomarkers: [
      "Elevated erythema index and surface texture roughness",
      "Moderate dry scaling across ill-defined or patchy borders",
      "Broad 4\xD74 ViT spatial dispersion across affected skin patches"
    ],
    typicalSymptoms: [
      "Moderate-to-intense itching (pruritus)",
      "Dryness, erythema, and sub-acute or chronic relapsing flares",
      "Typically low deep-tissue pain unless fissures or secondary irritation occur"
    ]
  },
  psoriasis: {
    summary: "Chronic immune-mediated hyperproliferative pattern displaying well-demarcated erythematous plaques topped with silvery-white keratotic scales.",
    typicalBiomarkers: [
      "High plaque border sharpness and Sobel edge density",
      "Prominent bright desaturated scale score over erythematous plaques",
      "Elevated local micro-texture roughness with low annular clearing"
    ],
    typicalSymptoms: [
      "Chronic duration (months or recurring cycles)",
      "Mild-to-moderate itching with persistent redness",
      "Well-localized thickened plaques on extensor or focal areas"
    ]
  },
  acne: {
    summary: "Pilosebaceous inflammatory pattern featuring discrete erythematous papules, pustules, or localized tender nodules with minimal diffuse scaling.",
    typicalBiomarkers: [
      "High Difference-of-Gaussians (DoG) papule/pustule peak count",
      "Focal ViT patch attention concentration around discrete blemishes",
      "Localized erythema with low surface scaling"
    ],
    typicalSymptoms: [
      "Localized tenderness or pain and mild-to-moderate focal swelling",
      "Redness around discrete bumps over days to weeks",
      "Generally low generalized pruritus compared with eczematous rashes"
    ]
  },
  tinea: {
    summary: "Superficial dermatophyte pattern often forming an erythematous, mildly scaly expanding ring with relatively clearer central skin.",
    typicalBiomarkers: [
      "High radial annular ring score (active red border with central clearing)",
      "Irregular peripheral rim with mild peripheral scaling",
      "Low melanin dominance and distinct peripheral edge gradient"
    ],
    typicalSymptoms: [
      "Prominent localized itching",
      "Gradual outward expansion over weeks",
      "Low deep pain unless inflamed or secondarily irritated"
    ]
  },
  urticaria_contact: {
    summary: "Acute hypersensitivity wheal or contact dermatitis reaction presenting with broad smooth erythema, edema, and rapid onset.",
    typicalBiomarkers: [
      "High diffuse flush score and generalized erythema index",
      "High global dispersion across 4\xD74 patches with minimal surface scaling",
      "Low plaque edge sharpness and low melanin index"
    ],
    typicalSymptoms: [
      "Acute onset (hours to days)",
      "Marked itching accompanied by noticeable swelling and redness",
      "Warmth or stinging sensitivity after topical/environmental exposure"
    ]
  },
  pigmented_lesion: {
    summary: "Melanin-dominant macule, nevus, or pigmented lesion screened via visual ABCDE indicators (asymmetry, border irregularity, color variegation).",
    typicalBiomarkers: [
      "Elevated melanin index with low inflammatory erythema",
      "Color variegation across brown/tan/dark tones",
      "Quantified ABCDE border irregularity and geometric/tonal asymmetry"
    ],
    typicalSymptoms: [
      "Usually chronic or long-standing presence",
      "Minimal acute itching, pain, or swelling unless irritated or evolving",
      "Requires monitoring for recent size, shape, or color evolution"
    ]
  },
  healthy: {
    summary: "Baseline intact skin appearance with balanced tone, low erythema, minimal focal lesion segmentation, and low reported symptom burden.",
    typicalBiomarkers: [
      "Minimal segmented lesion coverage and low erythema/melanin spikes",
      "Low surface scaling and absence of discrete papules or annular rings",
      "Even 4\xD74 spatial attention without high-salience pathology focus"
    ],
    typicalSymptoms: [
      "Absence of significant itching, redness, pain, or swelling",
      "Stable baseline comfort suitable for preventive barrier care",
      "Routine sun protection and gentle hydration maintenance"
    ]
  }
};
var CONDITION_CATALOG = CONDITION_IDS.map((id) => ({
  id,
  label: CONDITION_LABELS[id],
  ...CONDITION_DETAILS[id]
}));
var BASELINE_CARE = {
  eczema: {
    amRoutine: [
      "Cleanse gently with a lukewarm, soap-free, fragrance-free syndet wash (no hot water).",
      "Apply a ceramide- and colloidal-oatmeal-rich barrier cream onto slightly damp skin within 3 minutes.",
      "Finish exposed areas with a mineral broad-spectrum SPF 30+ (zinc oxide / titanium dioxide) to avoid chemical filter sting."
    ],
    pmRoutine: [
      "Rinse with tepid water or gentle non-foaming lipid cleanser; pat dry softly without rubbing.",
      "Layer a humectant serum (glycerin or hyaluronic acid) followed by a thick fragrance-free ceramide ointment or petrolatum seal."
    ],
    safeActives: ["Ceramides (NP/AP/EOP)", "Colloidal oatmeal", "Glycerin", "Panthenol (B5)", "Squalane"],
    ingredientsToAvoid: [
      "Added fragrance & essential oils",
      "Denatured alcohol / harsh sulfates (SLS)",
      "Leave-on alpha/beta hydroxy acids (glycolic, salicylic) on active dry patches"
    ],
    nutritionFoods: [
      "Fatty cold-water fish (salmon, sardines, mackerel) for omega-3 anti-inflammatory lipids",
      "Fermented foods (plain yogurt, kefir, kimchi) and high-fiber vegetables supporting gut-skin barrier balance",
      "Flaxseeds, walnuts, and extra-virgin olive oil"
    ],
    micronutrients: ["Omega-3 fatty acids (EPA/DHA)", "Vitamin D", "Zinc", "Probiotic dietary strains"],
    hydrationGuidance: "Aim for consistent daily fluid intake (~2\u20132.5 L water/herbal fluids) paired with topical occlusion to lock moisture into compromised stratum corneum.",
    triggersToLimit: [
      "Prolonged hot showers and dry indoor heating without humidification",
      "Wool or rough synthetic clothing directly over irritated skin",
      "High-glycemic refined snacks and known personal food allergens (if physician-confirmed)"
    ]
  },
  psoriasis: {
    amRoutine: [
      "Use a mild, non-stripping cream cleanser with lukewarm water; avoid scrubbing plaques mechanically.",
      "Apply an emollient moisturizer rich in urea (low-strength cosmetic 5\u201310%) or ceramides to soften surface scales gently.",
      "Protect exposed skin daily with a soothing broad-spectrum SPF 30+ moisturizer."
    ],
    pmRoutine: [
      "Soak or bathe briefly in lukewarm water (under 10 minutes) to hydrate thickened keratin softly.",
      "Apply a rich ceramide/shea barrier balm immediately after bathing to reduce overnight transepidermal water loss."
    ],
    safeActives: [
      "Ceramides",
      "Cosmetic-strength urea (5\u201310%)",
      "Niacinamide (low 2\u20134%)",
      "Colloidal oatmeal",
      "Petrolatum / dimethicone barrier sealants"
    ],
    ingredientsToAvoid: [
      "Abrasive physical scrubs, loofahs, or picking plaques (risk of Koebner flare)",
      "Alcohol-heavy toners and strongly fragranced lotions",
      "Unmonitored harsh peeling acids over cracked or bleeding plaques"
    ],
    nutritionFoods: [
      "Mediterranean-style anti-inflammatory meals (leafy greens, berries, colorful vegetables)",
      "Oily fish, walnuts, and chia seeds rich in omega-3 fatty acids",
      "Turmeric, ginger, and extra-virgin olive oil polyphenols"
    ],
    micronutrients: ["Vitamin D3", "Omega-3 EPA/DHA", "Selenium", "Folate"],
    hydrationGuidance: "Maintain steady hydration throughout the day and pair internal fluids with indoor humidity (40\u201350%) to reduce plaque fissuring.",
    triggersToLimit: [
      "Alcohol excess and smoking, which are strongly linked with systemic inflammatory flares",
      "High-sugar processed foods and saturated-fat-heavy fast foods",
      "Skin trauma, tight friction bands, and unmanaged psychological stress"
    ]
  },
  acne: {
    amRoutine: [
      "Wash gently with a pH-balanced (~5.5), non-comedogenic gel cleanser; avoid over-washing.",
      "Apply a lightweight, oil-free niacinamide (2\u20135%) hydrating gel to support sebum balance and barrier calm.",
      "Use a non-comedogenic, matte-finish broad-spectrum SPF 30+ to prevent post-inflammatory dark marks."
    ],
    pmRoutine: [
      "Remove sunscreen/sebum thoroughly with a gentle non-comedogenic cleanser.",
      "Apply a lightweight barrier-friendly moisturizer (squalane/panthenol/ceramide gel-cream) before any targeted OTC blemish care."
    ],
    safeActives: [
      "Niacinamide (2\u20135%)",
      "Zinc PCA",
      "Azelaic acid (cosmetic gentle strength when non-tender)",
      "Centella asiatica / panthenol",
      "Hydrocolloid patches for surface spots"
    ],
    ingredientsToAvoid: [
      "Heavy comedogenic oils (raw coconut oil, cocoa butter on acne-prone zones)",
      "Harsh walnut/apricot physical scrubs or popping/squeezing lesions",
      "Layering multiple drying alcohols and strong acids simultaneously"
    ],
    nutritionFoods: [
      "Low-glycemic whole grains (steel-cut oats, quinoa, legumes) to stabilize insulin/IGF-1 signaling",
      "Zinc-rich pumpkin seeds, lentils, and leafy greens",
      "Omega-3 rich fish and green tea polyphenols"
    ],
    micronutrients: ["Zinc", "Omega-3 fatty acids", "Vitamin A precursors (beta-carotene)", "Vitamin E"],
    hydrationGuidance: "Replace sugary sodas and high-glycemic beverages with plain water or unsweetened green tea (~2\u20132.5 L/day) to support balanced skin turnover.",
    triggersToLimit: [
      "High-glycemic sugary snacks, white bread, and skim-milk excess if flare-linked",
      "Occlusive helmet/chin-strap friction without post-sweat cleansing",
      "Frequent face-touching or unwashed pillowcases"
    ]
  },
  tinea: {
    amRoutine: [
      "Gently wash the area with mild, fragrance-free cleanser and pat completely dry using a dedicated clean towel.",
      "Keep affected skin dry, cool, and ventilated; wear loose breathable cotton fabrics.",
      "Consult a pharmacist or clinician regarding appropriate targeted topical antifungal evaluation rather than soothing steroid creams."
    ],
    pmRoutine: [
      "Cleanse gently after sweating or evening activity and dry skin folds thoroughly before sleep.",
      "Launder towels, socks, and bedding in hot water to prevent superficial fungal re-exposure."
    ],
    safeActives: [
      "Gentle pH-balanced non-irritating cleanser",
      "Breathable zinc-oxide protective barrier around friction folds (only if dry & non-occlusive)",
      "Clean moisture-wicking cotton layering"
    ],
    ingredientsToAvoid: [
      "Unprescribed OTC hydrocortisone or topical steroids (can suppress local immunity and worsen fungal spread / tinea incognito)",
      "Heavy occlusive oils or thick petrolatum traps in warm, moist skin folds",
      "Shared towels, razors, or tight non-breathable synthetic clothing"
    ],
    nutritionFoods: [
      "Low-refined-sugar whole foods (non-starchy vegetables, lean proteins, legumes)",
      "Garlic, oregano, and probiotic yogurt/kefir supporting balanced microbiome resilience",
      "Zinc- and vitamin-C-rich whole fruits and seeds"
    ],
    micronutrients: ["Zinc", "Vitamin C", "Vitamin D", "B-complex vitamins"],
    hydrationGuidance: "Stay well hydrated internally with plain water while keeping the external skin surface dry and ventilated after bathing.",
    triggersToLimit: [
      "Prolonged dampness from sweaty gym clothes or wet swimwear",
      "High-sugar snacks and refined carbohydrates",
      "Self-treating suspected ringworm with leftover steroid creams"
    ]
  },
  urticaria_contact: {
    amRoutine: [
      "Rinse gently with cool-to-lukewarm water to remove any potential surface allergen or irritant; skip active serums.",
      "Apply a minimal-ingredient, fragrance-free barrier lotion (panthenol or colloidal oatmeal) on calm intact areas.",
      "Shield sensitive reactive skin with physical shade or gentle mineral SPF if going outdoors."
    ],
    pmRoutine: [
      "Take a brief cool/lukewarm shower with plain water or ultra-mild soap-free cleanser to wash away environmental pollen/residue.",
      "Apply a chilled fragrance-free soothing gel or simple ceramide cream and wear loose soft cotton."
    ],
    safeActives: [
      "Colloidal oatmeal",
      "Panthenol (vitamin B5)",
      "Bisabolol / allantoin",
      "Minimal-ingredient ceramide emulsion"
    ],
    ingredientsToAvoid: [
      "All newly introduced cosmetics, fragrances, dyes, and botanical essential oils",
      "Harsh detergents, fabric softeners, or nickel/latex contact triggers",
      "Exfoliating acids, retinoids, and warming/tingling mentholated creams"
    ],
    nutritionFoods: [
      "Fresh, minimally processed anti-inflammatory foods (broccoli, blueberries, apples rich in quercetin)",
      "Ginger, turmeric, and vitamin-C-rich bell peppers/citrus (if tolerated)",
      "Freshly cooked lean proteins rather than aged/fermented leftovers during acute hives"
    ],
    micronutrients: ["Vitamin C", "Quercetin (dietary flavonoids)", "Vitamin D", "Magnesium"],
    hydrationGuidance: "Drink cool water steadily throughout the day and avoid hot beverages or alcohol while acute flushing and wheals are active.",
    triggersToLimit: [
      "Suspected new detergents, skincare products, metals, or plants",
      "High-histamine aged cheeses, cured meats, shellfish, and alcohol during acute flares",
      "Hot baths, tight elastic bands, and vigorous scratching"
    ]
  },
  pigmented_lesion: {
    amRoutine: [
      "Cleanse gently without abrasive friction over the pigmented spot.",
      "Apply broad-spectrum SPF 50+ sunscreen daily (reapplying every 2 hours outdoors) to prevent UV-driven pigment darkening.",
      "Monitor the lesion visually or with ruler-referenced photos monthly for ABCDE changes without attempting at-home removal."
    ],
    pmRoutine: [
      "Cleanse gently with mild non-irritating wash to remove daytime sunscreen.",
      "Apply a simple fragrance-free hydrating moisturizer; avoid bleaching or peeling agents over an unassessed pigmented lesion."
    ],
    safeActives: [
      "Broad-spectrum mineral UV filters (zinc oxide / titanium dioxide)",
      "Simple glycerin / ceramide hydration around surrounding skin"
    ],
    ingredientsToAvoid: [
      "At-home chemical peels, caustic mole-removal pastes, or abrasive scrubs over the lesion",
      "Unmonitored skin-lightening/hydroquinone products masking lesion border evolution",
      "Direct midday UV exposure and tanning beds"
    ],
    nutritionFoods: [
      "Antioxidant-rich deeply colored berries, tomatoes (lycopene), and dark leafy greens (lutein)",
      "Green tea polyphenols and omega-3 fatty fish supporting cellular UV defense",
      "Cruciferous vegetables (broccoli, kale)"
    ],
    micronutrients: ["Vitamin D (via diet/supplementation rather than UV tanning)", "Vitamin C", "Vitamin E", "Carotenoids"],
    hydrationGuidance: "Maintain regular hydration with water and antioxidant-rich unsweetened green tea while prioritizing strict photoprotection.",
    triggersToLimit: [
      "Unprotected UV sun exposure and sunburns",
      "Artificial tanning lamps/beds",
      "Picking, scratching, or self-excising pigmented spots"
    ]
  },
  healthy: {
    amRoutine: [
      "Cleanse gently with a pH-balanced mild cleanser or lukewarm water splash.",
      "Apply a lightweight antioxidant + ceramide/hyaluronic moisturizer suited to skin type.",
      "Finish with daily broad-spectrum SPF 30+ to preserve collagen and prevent UV damage."
    ],
    pmRoutine: [
      "Wash away daily sunscreen and environmental particulates with a gentle non-stripping cleanser.",
      "Apply a nourishing ceramide/niacinamide night lotion to support overnight barrier repair."
    ],
    safeActives: ["Ceramides", "Hyaluronic acid", "Niacinamide", "Vitamin C (gentle antioxidant)", "Broad-spectrum mineral/hybrid SPF"],
    ingredientsToAvoid: [
      "Over-exfoliating with multiple strong acids daily",
      "Unnecessarily high-fragrance washes that strip natural skin lipids"
    ],
    nutritionFoods: [
      "Balanced colorful vegetables, berries, legumes, and whole grains",
      "Healthy fats from olive oil, avocado, walnuts, and fatty fish",
      "Adequate lean or plant protein for collagen maintenance"
    ],
    micronutrients: ["Vitamin C", "Vitamin E", "Omega-3 fatty acids", "Zinc"],
    hydrationGuidance: "Drink ~2\u20132.5 L of water daily adjusted for climate and exercise, supporting supple baseline skin hydration.",
    triggersToLimit: [
      "Unprotected prolonged UV exposure",
      "Chronic sleep deprivation and excessive added dietary sugar",
      "Smoking and excessive alcohol intake"
    ]
  }
};
function computeTriage(condition, symptoms, visual, uncertainty) {
  const b = visual.biomarkers;
  const hasElevatedAbcde = condition === "pigmented_lesion" && (b.asymmetryScore >= 0.45 || b.borderIrregularity >= 0.45 || b.colorVariegation >= 0.45);
  const highAcuteSeverity = symptoms.pain >= 7 || symptoms.swelling >= 7;
  const uncertainWithSevereSymptoms = uncertainty.isUncertain && (symptoms.pain >= 5 || symptoms.swelling >= 5 || symptoms.redness >= 8);
  let urgency = "routine";
  if (hasElevatedAbcde || highAcuteSeverity || uncertainWithSevereSymptoms) {
    urgency = "prompt_evaluation";
  } else if (uncertainty.isUncertain || symptoms.duration === "chronic_months" && condition !== "healthy" || symptoms.itching >= 7 || symptoms.redness >= 7) {
    urgency = "recommended_visit";
  }
  let headline = "Routine Preventive Skin Monitoring";
  let rationale = "Current visual indicators and reported symptoms appear mild and low-urgency for preliminary educational screening.";
  let recommendedAction = "Follow gentle barrier-supportive skin care, sun protection, and routine monitoring. Schedule a non-urgent clinician visit if symptoms persist, worsen, or cause concern.";
  if (urgency === "prompt_evaluation") {
    headline = "Prompt Dermatologist / Clinical Evaluation Advised";
    const drivers = [];
    if (hasElevatedAbcde) {
      drivers.push(
        `elevated pigmented ABCDE indicators (asymmetry ${b.asymmetryScore.toFixed(2)}, border irregularity ${b.borderIrregularity.toFixed(2)}, color variegation ${b.colorVariegation.toFixed(2)})`
      );
    }
    if (symptoms.pain >= 7) {
      drivers.push(`high reported pain (${symptoms.pain}/10)`);
    }
    if (symptoms.swelling >= 7) {
      drivers.push(`marked reported swelling (${symptoms.swelling}/10)`);
    }
    if (uncertainWithSevereSymptoms) {
      drivers.push("uncertain or conflicting multimodal signals alongside acute symptom intensity");
    }
    rationale = `Preliminary screen flagged ${drivers.join(" and ")}. These features warrant timely in-person clinical examination rather than self-care alone.`;
    recommendedAction = "Book a prompt appointment with a board-certified dermatologist or urgent-care clinician for in-person dermoscopy or physical examination. Seek emergency care immediately if red-flag symptoms develop.";
  } else if (urgency === "recommended_visit") {
    headline = "Recommended Outpatient Dermatologist Consultation";
    const drivers = [];
    if (uncertainty.isUncertain) {
      drivers.push("elevated screening uncertainty or image-quality limitations");
    }
    if (symptoms.duration === "chronic_months" && condition !== "healthy") {
      drivers.push("chronic multi-month lesion persistence");
    }
    if (symptoms.itching >= 7 || symptoms.redness >= 7) {
      drivers.push(
        `significant flare intensity (itching ${symptoms.itching}/10, redness ${symptoms.redness}/10)`
      );
    }
    rationale = `Outpatient professional review is recommended due to ${drivers.join(", ")}.`;
    recommendedAction = "Schedule a routine-to-timely dermatologist or primary-care consultation with clear photos and a symptom/product timeline for accurate in-person diagnosis.";
  }
  const redFlags = [
    "Rapidly spreading warmth, bright red streaks, or worsening tenderness (possible secondary skin infection/cellulitis)",
    "Pus, yellow crusting, oozing blisters, or systemic fever and chills",
    "A pigmented spot that is rapidly changing in size/shape/color, crusting, itching persistently, or bleeding spontaneously",
    "Facial, lip, eyelid, or tongue swelling, hives with dizziness, or difficulty breathing (seek emergency medical care immediately)"
  ];
  return {
    urgency,
    headline,
    rationale,
    redFlags,
    recommendedAction
  };
}
function buildRecommendations(condition, symptoms, visual, uncertainty) {
  const base = BASELINE_CARE[condition];
  const amRoutine = [...base.amRoutine];
  const pmRoutine = [...base.pmRoutine];
  const safeActives = [...base.safeActives];
  const ingredientsToAvoid = [...base.ingredientsToAvoid];
  const nutritionFoods = [...base.nutritionFoods];
  const micronutrients = [...base.micronutrients];
  const triggersToLimit = [...base.triggersToLimit];
  const symptomAdaptations = [];
  const isAcuteTender = symptoms.pain >= 6 || symptoms.swelling >= 6 || symptoms.redness >= 8;
  if (isAcuteTender) {
    const acuteNotice = "Acute Flare Barrier-Only Step: Pause all exfoliating acids (AHA/BHA), retinoids, and benzoyl peroxide until acute pain, swelling, or intense redness subsides.";
    const calmAmStep = "Acute Calm Mode: Rinse only with cool-to-lukewarm water and apply a bland, fragrance-free ceramide/petrolatum barrier balm \u2014 skip active treatments and cleansers until tenderness eases.";
    const calmPmStep = "Acute Calm Mode: Gently rinse with lukewarm water and apply a bland, non-foaming ceramide/petrolatum barrier balm only; pause exfoliating acids, retinoids, and benzoyl peroxide.";
    if (amRoutine.length > 0) {
      amRoutine[0] = calmAmStep;
    } else {
      amRoutine.push(calmAmStep);
    }
    if (pmRoutine.length > 0) {
      pmRoutine[0] = calmPmStep;
    } else {
      pmRoutine.push(calmPmStep);
    }
    ingredientsToAvoid.unshift(
      "Exfoliating acids (AHA/BHA), retinoids, and benzoyl peroxide (pause temporarily during acute tenderness, swelling, or intense redness)"
    );
    symptomAdaptations.push(acuteNotice);
  }
  if (symptoms.itching >= 7) {
    const itchNotice = "High Pruritus Adaptation: Apply a clean cool damp compress for 5\u201310 minutes before moisturizing, keep nails trimmed, and cover reactive areas with breathable cotton to minimize scratching trauma.";
    pmRoutine.push(
      "Before sleep, apply a 5\u201310 minute cool damp compress followed by fragrance-free emollient and loose cotton layering to protect against night scratching."
    );
    symptomAdaptations.push(itchNotice);
  }
  if (symptoms.duration === "chronic_months") {
    symptomAdaptations.push(
      "Chronic Timeline Adaptation: Maintain a structured 2\u20134 week flare, diet, detergent, and skincare product diary to share with your dermatologist for pattern identification."
    );
  }
  if (uncertainty.isUncertain) {
    symptomAdaptations.push(
      "Conservative Care Under Uncertainty: Because screening confidence is reduced or signals conflict, stick strictly to bland gentle cleansing, barrier moisturizing, and mineral SPF until clinically examined."
    );
  }
  if (symptomAdaptations.length === 0) {
    symptomAdaptations.push(
      "Baseline Symptom Adaptation: Reported pain, swelling, and itching are mild or below acute flare thresholds; follow standard gentle barrier maintenance and sun protection."
    );
  }
  const recommendations = {
    amRoutine,
    pmRoutine,
    safeActives,
    ingredientsToAvoid,
    nutritionFoods,
    micronutrients,
    hydrationGuidance: base.hydrationGuidance,
    triggersToLimit,
    symptomAdaptations
  };
  const triage = computeTriage(condition, symptoms, visual, uncertainty);
  return {
    recommendations,
    triage
  };
}

// server/engine/classifier.ts
var SOFTMAX_TEMPERATURE = 0.14;
function clamp01(value) {
  if (!Number.isFinite(value)) return 0;
  return value < 0 ? 0 : value > 1 ? 1 : value;
}
function clampRange(value, min, max) {
  if (!Number.isFinite(value)) return min;
  return value < min ? min : value > max ? max : value;
}
function normalizeSymptoms(symptoms) {
  const itch = clamp01(symptoms.itching / 10);
  const red = clamp01(symptoms.redness / 10);
  const pain = clamp01(symptoms.pain / 10);
  const swell = clamp01(symptoms.swelling / 10);
  const chronic = symptoms.duration === "chronic_months" ? 0.95 : symptoms.duration === "weeks" ? 0.55 : 0.15;
  const acute = 1 - chronic;
  const weeksPeak = symptoms.duration === "weeks" ? 1 : symptoms.duration === "chronic_months" ? 0.55 : 0.35;
  return { itch, red, pain, swell, chronic, acute, weeksPeak };
}
function computeVisualScores(visual) {
  const b = visual.biomarkers;
  const c = visual.cnnLocal;
  const v = visual.vitAttention;
  const nonMelanin = clamp01(1 - 0.75 * Math.max(0, b.melaninIndex - 0.25));
  const lowAnnular = clamp01(1 - 0.7 * Math.max(0, c.annularRingScore - 0.25));
  const lowPapule = clamp01(1 - 0.65 * Math.max(0, c.papulePustuleScore - 0.25));
  const eczemaPlaqueDamp = clamp01(1 - 0.75 * Math.max(0, c.plaqueSharpness - 0.5));
  const eczema = clamp01(
    (0.28 * b.erythemaIndex + 0.28 * b.textureRoughness + 0.2 * clamp01(b.scalingScore * 1.15) + 0.14 * v.globalDispersion + 0.1 * clamp01(1 - c.diffuseFlushScore * 0.7)) * eczemaPlaqueDamp * nonMelanin * lowAnnular * lowPapule
  );
  const psoriasis = clamp01(
    (0.36 * b.scalingScore + 0.3 * c.plaqueSharpness + 0.16 * b.erythemaIndex + 0.1 * c.sobelEdgeDensity + 0.08 * b.textureRoughness) * nonMelanin * lowAnnular * lowPapule
  );
  const papuleGate = clamp01(0.35 + 0.65 * clamp01(c.papulePustuleScore * 2.5));
  const acne = clamp01(
    (0.46 * c.papulePustuleScore + 0.2 * b.erythemaIndex + 0.16 * v.focalConcentration + 0.1 * c.microTextureEnergy + 0.08 * clamp01(1 - b.scalingScore)) * papuleGate * clamp01(1 - 0.75 * Math.max(0, b.scalingScore - 0.3)) * nonMelanin * lowAnnular
  );
  const annularGate = clamp01(0.3 + 0.7 * clamp01(c.annularRingScore * 2.4));
  const tinea = clamp01(
    (0.56 * c.annularRingScore + 0.2 * b.erythemaIndex + 0.14 * b.borderIrregularity + 0.1 * clamp01(b.scalingScore * 1.4) + 0.1 * Math.max(0, c.annularRingScore - 0.35)) * annularGate * nonMelanin * clamp01(1 - 0.55 * Math.max(0, c.papulePustuleScore - 0.3))
  );
  const urticaria_contact = clamp01(
    (0.4 * c.diffuseFlushScore + 0.28 * b.erythemaIndex + 0.2 * v.globalDispersion + 0.12 * clamp01(1 - b.scalingScore) * clamp01(b.erythemaIndex * 2)) * clamp01(1 - 0.75 * Math.max(0, b.scalingScore - 0.22)) * nonMelanin * clamp01(1 - 0.65 * Math.max(0, c.annularRingScore - 0.28)) * clamp01(1 - 0.6 * Math.max(0, c.plaqueSharpness - 0.5)) * clamp01(1 - 0.55 * Math.max(0, c.papulePustuleScore - 0.3))
  );
  const pigmentGate = clamp01(b.melaninIndex / 0.38);
  const pigmented_lesion = clamp01(
    (0.46 * b.melaninIndex + 0.18 * b.colorVariegation + 0.14 * b.asymmetryScore + 0.12 * b.borderIrregularity + 0.1 * v.focalConcentration + 0.1 * Math.max(0, b.melaninIndex - 0.35)) * pigmentGate * clamp01(1 - 0.75 * Math.max(0, b.erythemaIndex - 0.25)) * clamp01(1 - 0.7 * Math.max(0, b.scalingScore - 0.25))
  );
  const maxPathologySignal = Math.max(
    b.erythemaIndex,
    b.melaninIndex,
    b.scalingScore,
    c.papulePustuleScore,
    c.annularRingScore,
    c.diffuseFlushScore
  );
  const healthy = clamp01(
    (0.28 * clamp01(1 - b.lesionCoverageRatio * 2.5) + 0.24 * clamp01(1 - b.erythemaIndex * 1.4) + 0.16 * clamp01(1 - b.colorVariegation * 1.3) + 0.16 * clamp01(1 - b.scalingScore * 1.5) + 0.16 * clamp01(1 - c.papulePustuleScore * 1.5)) * clamp01(1 - 0.85 * Math.max(0, maxPathologySignal - 0.3)) * clamp01(1 - 0.7 * Math.max(0, b.melaninIndex - 0.25))
  );
  return {
    eczema,
    psoriasis,
    acne,
    tinea,
    urticaria_contact,
    pigmented_lesion,
    healthy
  };
}
function computeSymptomScores(s) {
  const activeItchRed = clamp01(0.65 * s.itch + 0.35 * s.red);
  const eczema = clamp01(
    0.48 * s.itch + 0.22 * s.red + 0.2 * Math.max(s.weeksPeak, s.chronic * 0.9) * activeItchRed + 0.1 * (1 - s.pain) * s.itch - 0.18 * Math.max(0, s.pain - 0.55) - 0.14 * s.acute * s.swell
  );
  const activePsoriasis = clamp01(0.45 * s.red + 0.55 * Math.min(1, s.itch * 1.4));
  const moderateItchFit = clamp01(1 - Math.abs(s.itch - 0.5) * 1.1) * clamp01(s.itch * 2.5);
  const psoriasis = clamp01(
    0.28 * s.red + 0.24 * moderateItchFit + 0.36 * s.chronic * activePsoriasis + 0.12 * (1 - s.swell * 0.7 - s.pain * 0.3) * activePsoriasis
  );
  const activeAcne = clamp01(0.45 * s.pain + 0.3 * s.swell + 0.25 * s.red);
  const acne = clamp01(
    0.42 * s.pain + 0.28 * s.swell + 0.22 * s.red + 0.16 * (1 - s.itch) * activeAcne - 0.18 * Math.max(0, s.itch - 0.65)
  );
  const activeTinea = clamp01(0.6 * s.itch + 0.4 * s.red);
  const tinea = clamp01(
    0.46 * s.itch + 0.2 * s.red + 0.26 * s.weeksPeak * activeTinea + 0.12 * (1 - s.pain) * s.itch - 0.15 * Math.max(0, s.pain - 0.55)
  );
  const activeUrticaria = clamp01(0.4 * s.itch + 0.35 * s.swell + 0.25 * s.red);
  const urticaria_contact = clamp01(
    0.32 * s.itch + 0.28 * s.swell + 0.18 * s.red + 0.3 * s.acute * activeUrticaria
  );
  const symptomQuietness = clamp01(
    1 - (0.35 * s.itch + 0.3 * s.pain + 0.2 * s.swell + 0.15 * s.red)
  );
  const pigmented_lesion = clamp01(
    (0.42 * symptomQuietness + 0.38 * s.chronic * symptomQuietness) * clamp01(1 - 0.55 * Math.max(0, s.itch - 0.45))
  );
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
    healthy
  };
}
function computeModalityAgreement(visualScores, symptomScores) {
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
  return clamp01(0.7 * cosineSim + 0.3 * symmetricTopSupport);
}
function buildFeatureContributions(topCondition, visual, symptoms, s, quality) {
  const b = visual.biomarkers;
  const c = visual.cnnLocal;
  const v = visual.vitAttention;
  const isHealthy = topCondition === "healthy";
  const isPigmented = topCondition === "pigmented_lesion";
  const candidates = [];
  if (isHealthy) {
    candidates.push(
      {
        feature: "Low Lesion Coverage & Erythema",
        category: "visual_biomarker",
        rawImpact: clamp01(1 - Math.max(b.lesionCoverageRatio, b.erythemaIndex)) * 0.95,
        explanation: `Minimal focal lesion coverage (${Math.round(b.lesionCoverageRatio * 100)}%) and calm erythema index (${b.erythemaIndex.toFixed(2)}) match baseline skin.`
      },
      {
        feature: "Uniform Chromatic & Melanin Balance",
        category: "visual_biomarker",
        rawImpact: clamp01(1 - Math.max(b.colorVariegation, b.melaninIndex)) * 0.85,
        explanation: `Even skin pigmentation (${b.melaninIndex.toFixed(2)}) and low color variegation (${b.colorVariegation.toFixed(2)}) show no suspicious chromatic focal shifts.`
      },
      {
        feature: "Low Local Edge & Papule Energy",
        category: "cnn_local",
        rawImpact: clamp01(1 - Math.max(c.papulePustuleScore, c.plaqueSharpness, c.annularRingScore)) * 0.8,
        explanation: `CNN local filters detect smooth surface continuity without discrete papules (${c.papulePustuleScore.toFixed(2)}) or plaque borders (${c.plaqueSharpness.toFixed(2)}).`
      },
      {
        feature: "Balanced 4\xD74 Spatial Attention",
        category: "vit_attention",
        rawImpact: v.globalDispersion * 0.72,
        explanation: `ViT attention dispersion (${v.globalDispersion.toFixed(2)}) spreads evenly across the 4\xD74 grid rather than locking onto a focal lesion.`
      }
    );
  } else {
    candidates.push(
      {
        feature: "Erythema / Hemoglobin Index",
        category: "visual_biomarker",
        rawImpact: isPigmented ? clamp01(1 - b.erythemaIndex) * 0.45 : b.erythemaIndex * 0.92,
        explanation: isPigmented ? `Low erythema index (${b.erythemaIndex.toFixed(2)}) helps distinguish melanin pigmentation from active inflammatory lesions.` : `Relative hemoglobin/erythema intensity measured at ${b.erythemaIndex.toFixed(2)} within the lesion region.`
      },
      {
        feature: "Surface Scaling & Keratin Flaking",
        category: "visual_biomarker",
        rawImpact: topCondition === "psoriasis" || topCondition === "eczema" ? b.scalingScore * 1.05 : b.scalingScore * 0.65,
        explanation: `Silvery/dry scale detection measured at ${b.scalingScore.toFixed(2)} across erythematous boundaries.`
      },
      {
        feature: "Melanin & Chromatic Variegation",
        category: "visual_biomarker",
        rawImpact: isPigmented ? (0.65 * b.melaninIndex + 0.35 * b.colorVariegation) * 1.15 : b.melaninIndex * 0.55,
        explanation: `Melanin index (${b.melaninIndex.toFixed(2)}) and color variegation (${b.colorVariegation.toFixed(2)}) quantify pigment depth and tonal spread.`
      },
      {
        feature: "Border Irregularity & Asymmetry (ABCDE)",
        category: "visual_biomarker",
        rawImpact: isPigmented || topCondition === "tinea" ? (0.55 * b.borderIrregularity + 0.45 * b.asymmetryScore) * 0.95 : 0.5 * (b.borderIrregularity + b.textureRoughness) * 0.65,
        explanation: `Isoperimetric border irregularity (${b.borderIrregularity.toFixed(2)}) and axis asymmetry (${b.asymmetryScore.toFixed(2)}) characterize lesion geometry.`
      },
      {
        feature: topCondition === "psoriasis" ? "CNN Plaque Border Sharpness" : topCondition === "acne" ? "CNN DoG Papule/Pustule Peaks" : topCondition === "tinea" ? "CNN Annular Ring Morphology" : topCondition === "urticaria_contact" ? "CNN Diffuse Flush Continuity" : "CNN Micro-Texture & Edge Energy",
        category: "cnn_local",
        rawImpact: topCondition === "psoriasis" ? c.plaqueSharpness * 1.08 : topCondition === "acne" ? c.papulePustuleScore * 1.15 : topCondition === "tinea" ? c.annularRingScore * 1.18 : topCondition === "urticaria_contact" ? c.diffuseFlushScore * 1.08 : (0.55 * c.microTextureEnergy + 0.45 * c.sobelEdgeDensity) * 0.9,
        explanation: topCondition === "psoriasis" ? `Well-demarcated plaque boundary sharpness (${c.plaqueSharpness.toFixed(2)}) with Sobel edge density (${c.sobelEdgeDensity.toFixed(2)}).` : topCondition === "acne" ? `Multi-scale DoG filter detected discrete papule/pustule peaks (${c.papulePustuleScore.toFixed(2)}).` : topCondition === "tinea" ? `Radial profile detected peripheral erythematous ring with central clearing (${c.annularRingScore.toFixed(2)}).` : topCondition === "urticaria_contact" ? `Broad uniform flush pattern (${c.diffuseFlushScore.toFixed(2)}) with minimal hyperkeratotic edge sharpness.` : `Local micro-texture (${c.microTextureEnergy.toFixed(2)}) and edge gradients (${c.sobelEdgeDensity.toFixed(2)}) reflect surface disruption.`
      },
      {
        feature: "ViT 4\xD74 Spatial Patch Attention",
        category: "vit_attention",
        rawImpact: topCondition === "urticaria_contact" || topCondition === "eczema" ? v.globalDispersion * 0.85 : v.focalConcentration * 0.88,
        explanation: topCondition === "urticaria_contact" || topCondition === "eczema" ? `Patch attention dispersion (${v.globalDispersion.toFixed(2)}) shows broad spatial involvement across 4\xD74 regions.` : `Top-4 patch focal concentration (${v.focalConcentration.toFixed(2)}, max cell ${v.maxPatchWeight.toFixed(2)}) localizes the primary lesion.`
      }
    );
  }
  const durationLabel = symptoms.duration === "acute_days" ? "Acute (Days)" : symptoms.duration === "weeks" ? "Sub-acute (Weeks)" : "Chronic (Months+)";
  const calmSymptomFactor = clamp01(1 - Math.max(s.itch, s.red, s.pain, s.swell));
  candidates.push(
    {
      feature: "Reported Itching & Redness",
      category: "symptom",
      rawImpact: isHealthy || isPigmented ? calmSymptomFactor * 0.65 : Math.max(s.itch, s.red) * 0.92 + 0.12,
      explanation: `Patient-reported itching (${symptoms.itching}/10) and redness (${symptoms.redness}/10) directly modulate inflammatory screening weights.`
    },
    {
      feature: "Swelling, Pain & Onset Duration",
      category: "symptom",
      rawImpact: topCondition === "acne" || topCondition === "urticaria_contact" ? Math.max(s.pain, s.swell, s.acute * 0.7) * 0.95 + 0.15 : isPigmented || topCondition === "psoriasis" ? s.chronic * 0.75 + Math.max(s.pain, s.swell) * 0.25 + 0.1 : Math.max(s.pain, s.swell, s.chronic * 0.55) * 0.75 + 0.15,
      explanation: `Pain (${symptoms.pain}/10), swelling (${symptoms.swelling}/10), and ${durationLabel} timeline shift multimodal prior probabilities (image quality factor ${(quality.qualityScore * 100).toFixed(0)}%).`
    }
  );
  const sorted = [...candidates].sort((a, bItem) => bItem.rawImpact - a.rawImpact);
  const selected = sorted.slice(0, 7);
  const adjusted = selected.map((item) => ({
    ...item,
    positiveScore: Math.max(0.03, item.rawImpact)
  }));
  const total = adjusted.reduce((acc, item) => acc + item.positiveScore, 0) || 1;
  return adjusted.map((item) => ({
    feature: item.feature,
    category: item.category,
    weight: Number((item.positiveScore / total).toFixed(6)),
    explanation: item.explanation
  }));
}
function classifyMultimodal(visual, quality, symptoms) {
  const s = normalizeSymptoms(symptoms);
  const visualScores = computeVisualScores(visual);
  const symptomScores = computeSymptomScores(s);
  const qualityReliability = quality.passed ? clamp01(quality.qualityScore / 0.8) : clamp01(quality.qualityScore * 0.5);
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
      fusedLogit
    };
  });
  const maxLogit = Math.max(...rawEntries.map((entry) => entry.fusedLogit));
  const exps = rawEntries.map(
    (entry) => Math.exp((entry.fusedLogit - maxLogit) / SOFTMAX_TEMPERATURE)
  );
  const expSum = exps.reduce((acc, val) => acc + val, 0) || 1;
  const probabilities = rawEntries.map((entry, idx) => ({
    conditionId: entry.conditionId,
    label: entry.label,
    probability: clamp01(exps[idx] / expSum),
    visualScore: entry.visualScore,
    symptomScore: entry.symptomScore,
    fusedLogit: entry.fusedLogit
  })).sort((a, b) => {
    if (b.probability !== a.probability) return b.probability - a.probability;
    return CONDITION_IDS.indexOf(a.conditionId) - CONDITION_IDS.indexOf(b.conditionId);
  });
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
  let rawConfidence = 0.38 * probabilities[0].probability + 0.25 * quality.qualityScore + 0.2 * (1 - normalizedEntropy) + 0.17 * Math.min(1, topMargin * 1.4);
  if (!quality.passed) {
    rawConfidence *= 0.65;
  }
  if (modalityAgreement < 0.35) {
    rawConfidence *= 0.7 + 0.3 * modalityAgreement;
  }
  const calibratedConfidence = clampRange(rawConfidence, 0.05, 0.98);
  const reasons = [];
  if (!quality.passed) {
    const detail = quality.warnings.length > 0 ? quality.warnings.join(" ") : "Overall image quality score is below the 0.45 reliability gate.";
    reasons.push(`Image quality gate flagged input: ${detail}`);
  }
  if (normalizedEntropy > 0.74) {
    reasons.push(
      `High prediction entropy (${normalizedEntropy.toFixed(2)}) indicates overlapping visual and symptom patterns across multiple conditions.`
    );
  }
  if (topMargin < 0.1) {
    reasons.push(
      `Narrow top-2 probability margin (${(topMargin * 100).toFixed(1)}%) between ${probabilities[0].label} and ${probabilities[1].label}.`
    );
  }
  if (calibratedConfidence < 0.5) {
    reasons.push(
      `Calibrated confidence (${Math.round(calibratedConfidence * 100)}%) is below the 50% screening reliability threshold.`
    );
  }
  if (modalityAgreement < 0.35) {
    reasons.push(
      `Visual-vs-symptom modality mismatch detected (agreement ${(modalityAgreement * 100).toFixed(0)}%); reported symptoms diverge from image findings.`
    );
  }
  const uncertainty = {
    isUncertain: reasons.length > 0,
    calibratedConfidence,
    normalizedEntropy,
    topMargin,
    modalityAgreement,
    reasons
  };
  const contributions = buildFeatureContributions(
    topCondition,
    visual,
    symptoms,
    s,
    quality
  );
  return {
    topCondition,
    probabilities,
    uncertainty,
    contributions
  };
}

// server/engine/preprocess.ts
import { PNG as PNG2 } from "pngjs";
var TARGET_SIZE = 224;
var NEUTRAL_BG = 240;
function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}
function readOpaqueCompositedPixel(rgba, offset) {
  const r = rgba[offset];
  const g = rgba[offset + 1];
  const b = rgba[offset + 2];
  const a = rgba[offset + 3];
  if (a === 255) {
    return [r, g, b];
  }
  const alpha = a / 255;
  const invAlpha = 1 - alpha;
  return [
    r * alpha + NEUTRAL_BG * invAlpha,
    g * alpha + NEUTRAL_BG * invAlpha,
    b * alpha + NEUTRAL_BG * invAlpha
  ];
}
function preprocessTo224(image) {
  const { width, height, rgba } = image;
  if (width <= 0 || height <= 0 || rgba.length !== width * height * 4) {
    throw new ImageDecodeError(
      "INVALID_DIMENSIONS",
      `Cannot preprocess invalid image dimensions ${width}x${height}.`
    );
  }
  const cropSize = Math.min(width, height);
  const offsetX = Math.floor((width - cropSize) / 2);
  const offsetY = Math.floor((height - cropSize) / 2);
  const scale = cropSize / TARGET_SIZE;
  const outRgba = new Uint8Array(TARGET_SIZE * TARGET_SIZE * 4);
  const luminance = new Float32Array(TARGET_SIZE * TARGET_SIZE);
  for (let y = 0; y < TARGET_SIZE; y++) {
    const srcY = clamp(offsetY + (y + 0.5) * scale - 0.5, 0, height - 1);
    const y0 = Math.floor(srcY);
    const y1 = Math.min(y0 + 1, height - 1);
    const fy = srcY - y0;
    const invFy = 1 - fy;
    for (let x = 0; x < TARGET_SIZE; x++) {
      const srcX = clamp(offsetX + (x + 0.5) * scale - 0.5, 0, width - 1);
      const x0 = Math.floor(srcX);
      const x1 = Math.min(x0 + 1, width - 1);
      const fx = srcX - x0;
      const invFx = 1 - fx;
      const w00 = invFx * invFy;
      const w10 = fx * invFy;
      const w01 = invFx * fy;
      const w11 = fx * fy;
      const idx00 = (y0 * width + x0) * 4;
      const idx10 = (y0 * width + x1) * 4;
      const idx01 = (y1 * width + x0) * 4;
      const idx11 = (y1 * width + x1) * 4;
      const [r00, g00, b00] = readOpaqueCompositedPixel(rgba, idx00);
      const [r10, g10, b10] = readOpaqueCompositedPixel(rgba, idx10);
      const [r01, g01, b01] = readOpaqueCompositedPixel(rgba, idx01);
      const [r11, g11, b11] = readOpaqueCompositedPixel(rgba, idx11);
      const r = clamp(Math.round(r00 * w00 + r10 * w10 + r01 * w01 + r11 * w11), 0, 255);
      const g = clamp(Math.round(g00 * w00 + g10 * w10 + g01 * w01 + g11 * w11), 0, 255);
      const b = clamp(Math.round(b00 * w00 + b10 * w10 + b01 * w01 + b11 * w11), 0, 255);
      const pixelIdx = y * TARGET_SIZE + x;
      const outIdx = pixelIdx * 4;
      outRgba[outIdx] = r;
      outRgba[outIdx + 1] = g;
      outRgba[outIdx + 2] = b;
      outRgba[outIdx + 3] = 255;
      luminance[pixelIdx] = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    }
  }
  const outPng = new PNG2({ width: TARGET_SIZE, height: TARGET_SIZE });
  outPng.data.set(outRgba);
  const pngBuffer = PNG2.sync.write(outPng);
  const pngBase64 = `data:image/png;base64,${pngBuffer.toString("base64")}`;
  return {
    width: TARGET_SIZE,
    height: TARGET_SIZE,
    rgba: outRgba,
    luminance,
    pngBase64
  };
}

// server/engine/qualityGate.ts
function clamp012(value) {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}
function isLikelySkinOrLesionPixel(r, g, b, lum) {
  const maxRgb = Math.max(r, g, b);
  const minRgb = Math.min(r, g, b);
  const chroma = maxRgb - minRgb;
  if (chroma < 6 && lum < 230 || b > r * 1.15 || g > r * 1.12) {
    return false;
  }
  const warmSkin = r > g * 0.92 && r > b * 1.05 && r > 40;
  const erythematous = r - g > 18 && r > b;
  const melaninPigmented = r >= b && g >= b * 0.78 && r >= g * 0.9 && lum < 220;
  return warmSkin || erythematous || melaninPigmented;
}
function assessImageQuality(img) {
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
  const skinCoverage = clamp012(skinPixels / totalPixels);
  let lapSum = 0;
  let lapSqSum = 0;
  const interiorCount = (TARGET_SIZE - 2) * (TARGET_SIZE - 2);
  for (let y = 1; y < TARGET_SIZE - 1; y++) {
    const rowOffset = y * TARGET_SIZE;
    for (let x = 1; x < TARGET_SIZE - 1; x++) {
      const idx = rowOffset + x;
      const lap = luminance[idx] * -4 + luminance[idx - 1] + luminance[idx + 1] + luminance[idx - TARGET_SIZE] + luminance[idx + TARGET_SIZE];
      lapSum += lap;
      lapSqSum += lap * lap;
    }
  }
  const meanLap = lapSum / interiorCount;
  const rawSharpness = Math.max(0, lapSqSum / interiorCount - meanLap * meanLap);
  const warnings = [];
  if (rawBrightness < 42) {
    warnings.push("Image is too dark / underexposed; use brighter indirect lighting.");
  }
  if (rawBrightness > 228) {
    warnings.push("Image is overexposed / washed out; reduce direct flash or glare.");
  }
  if (rawContrast < 9) {
    warnings.push("Very low image contrast; lesion boundaries are hard to distinguish.");
  }
  if (rawSharpness < 18) {
    warnings.push("Image appears blurry or out of focus; hold camera steady and refocus.");
  }
  if (skinCoverage < 0.2) {
    warnings.push("Insufficient skin area detected in frame; center the affected skin region.");
  }
  const brightness = clamp012(rawBrightness / 255);
  const contrast = clamp012(rawContrast / 64);
  const sharpness = clamp012(rawSharpness / 200);
  const sharpnessScore = clamp012(rawSharpness / 100);
  const contrastScore = clamp012(rawContrast / 32);
  const coverageScore = clamp012(skinCoverage / 0.75);
  let exposureScore = 1;
  if (rawBrightness < 80) {
    exposureScore = clamp012((rawBrightness - 15) / (80 - 15));
  } else if (rawBrightness > 195) {
    exposureScore = clamp012((248 - rawBrightness) / (248 - 195));
  }
  const baseQuality = 0.3 * sharpnessScore + 0.25 * exposureScore + 0.2 * contrastScore + 0.25 * coverageScore;
  const warningPenalty = warnings.length > 0 ? Math.pow(0.65, warnings.length) : 1;
  const qualityScore = clamp012(baseQuality * warningPenalty);
  if (warnings.length === 0 && qualityScore < 0.45) {
    warnings.push("Overall image quality is marginal; capture a clearer, well-lit close-up.");
  }
  const passed = warnings.length === 0 && qualityScore >= 0.45;
  return {
    passed,
    qualityScore,
    sharpness,
    brightness,
    contrast,
    skinCoverage,
    warnings
  };
}

// server/engine/visualFeatures.ts
var PATCH_GRID_SIZE = 4;
var PATCH_SIZE = TARGET_SIZE / PATCH_GRID_SIZE;
function clamp013(value) {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}
function buildIntegralImage(plane, size) {
  const stride = size + 1;
  const integral = new Float64Array(stride * stride);
  for (let y = 1; y <= size; y++) {
    let rowSum = 0;
    const srcRow = (y - 1) * size;
    const dstRow = y * stride;
    const prevRow = (y - 1) * stride;
    for (let x = 1; x <= size; x++) {
      rowSum += plane[srcRow + x - 1];
      integral[dstRow + x] = integral[prevRow + x] + rowSum;
    }
  }
  return integral;
}
function boxMean(integral, size, cx, cy, radius) {
  const x0 = Math.max(0, cx - radius);
  const y0 = Math.max(0, cy - radius);
  const x1 = Math.min(size - 1, cx + radius);
  const y1 = Math.min(size - 1, cy + radius);
  const stride = size + 1;
  const sum = integral[(y1 + 1) * stride + (x1 + 1)] - integral[y0 * stride + (x1 + 1)] - integral[(y1 + 1) * stride + x0] + integral[y0 * stride + x0];
  const area = (x1 - x0 + 1) * (y1 - y0 + 1);
  return sum / area;
}
function computeStdDev(values) {
  if (values.length <= 1) return 0;
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
  }
  const mean = sum / values.length;
  let sq = 0;
  for (let i = 0; i < values.length; i++) {
    const d = values[i] - mean;
    sq += d * d;
  }
  return Math.sqrt(sq / values.length);
}
function extractVisualFeatures(img) {
  const { rgba, luminance } = img;
  const size = TARGET_SIZE;
  const totalPixels = size * size;
  let baseRSum = 0;
  let baseGSum = 0;
  let baseBSum = 0;
  let baseLumSum = 0;
  let baseCount = 0;
  for (let y = 8; y < size - 8; y++) {
    for (let x = 8; x < size - 8; x++) {
      const inInnerCore = x >= 24 && x < size - 24 && y >= 24 && y < size - 24;
      if (inInnerCore) continue;
      const idx = y * size + x;
      const p = idx * 4;
      baseRSum += rgba[p];
      baseGSum += rgba[p + 1];
      baseBSum += rgba[p + 2];
      baseLumSum += luminance[idx];
      baseCount++;
    }
  }
  const baseR = baseRSum / baseCount;
  const baseG = baseGSum / baseCount;
  const baseB = baseBSum / baseCount;
  const baseLum = baseLumSum / baseCount;
  const baseRedness = baseR - 0.5 * (baseG + baseB);
  const baseSum = Math.max(baseR + baseG + baseB, 1);
  const baseRNorm = baseR / baseSum;
  const baseGNorm = baseG / baseSum;
  const baseBNorm = baseB / baseSum;
  const erythemaMap = new Float32Array(totalPixels);
  const hemoglobinMap = new Float32Array(totalPixels);
  const melaninMap = new Float32Array(totalPixels);
  const rawMask = new Uint8Array(totalPixels);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = y * size + x;
      const p = idx * 4;
      const r = rgba[p];
      const g = rgba[p + 1];
      const b = rgba[p + 2];
      const lum = luminance[idx];
      const pixelRedness = r - 0.5 * (g + b);
      const relRedness = Math.max(0, pixelRedness - baseRedness);
      const hemo = Math.max(0, r - g - 1.25 * Math.max(0, g - b));
      const darknessDeficit = Math.max(0, baseLum - lum);
      const dr = r - baseR;
      const dg = g - baseG;
      const db = b - baseB;
      const rgbDelta = Math.sqrt(dr * dr + dg * dg + db * db);
      const rgbSum = Math.max(r + g + b, 1);
      const chromaticDelta = Math.abs(r / rgbSum - baseRNorm) + Math.abs(g / rgbSum - baseGNorm) + Math.abs(b / rgbSum - baseBNorm);
      erythemaMap[idx] = Math.max(relRedness, Math.max(0, hemo - 10));
      hemoglobinMap[idx] = hemo;
      const redOverTan = (r - g) / Math.max(r - b, 12);
      const nonRedWeight = clamp013(1 - (redOverTan - 0.68) / 0.24);
      const darkMelaninTone = r >= b && g >= b * 0.78 && r >= g * 0.9 ? clamp013((126 - lum) / 86) * nonRedWeight : 0;
      const effectiveDarkDeficit = darknessDeficit > 28 || chromaticDelta > 0.04 ? darknessDeficit : 0;
      const relMelanin = clamp013(effectiveDarkDeficit / 105) * nonRedWeight;
      melaninMap[idx] = Math.max(relMelanin, darkMelaninTone);
      const inCentralZone = x >= 20 && x < size - 20 && y >= 20 && y < size - 20;
      const chroma = Math.max(r, g, b) - Math.min(r, g, b);
      const isRedLesion = relRedness > 16 && rgbDelta > 22;
      const isPigmentedLesion = darknessDeficit > 32 && rgbDelta > 36 || darknessDeficit > 20 && chromaticDelta > 0.042;
      const isBrightScaleOnRoi = inCentralZone && lum - baseLum > 18 && rgbDelta > 28 && chroma < 42;
      if (isRedLesion || isPigmentedLesion || isBrightScaleOnRoi) {
        rawMask[idx] = 1;
      }
    }
  }
  const smoothedMask = new Uint8Array(totalPixels);
  for (let y = 1; y < size - 1; y++) {
    for (let x = 1; x < size - 1; x++) {
      let neighbors = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const row = (y + dy) * size;
        for (let dx = -1; dx <= 1; dx++) {
          neighbors += rawMask[row + x + dx];
        }
      }
      if (neighbors >= 5) {
        smoothedMask[y * size + x] = 1;
      }
    }
  }
  const lesionMask = new Uint8Array(totalPixels);
  let lesionPixels = 0;
  let roiDomainLesionPixels = 0;
  for (let y = 1; y < size - 1; y++) {
    for (let x = 1; x < size - 1; x++) {
      const idx = y * size + x;
      let val = smoothedMask[idx];
      if (val === 0) {
        let filledNeighbors = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const row = (y + dy) * size;
          for (let dx = -1; dx <= 1; dx++) {
            filledNeighbors += smoothedMask[row + x + dx];
          }
        }
        if (filledNeighbors >= 6) {
          val = 1;
        }
      }
      if (val === 1) {
        lesionMask[idx] = 1;
        lesionPixels++;
        if (x >= 20 && x < size - 20 && y >= 20 && y < size - 20) {
          roiDomainLesionPixels++;
        }
      }
    }
  }
  const sobelGrad = new Float32Array(totalPixels);
  const absLap = new Float32Array(totalPixels);
  let totalEdgeHits = 0;
  let centralAbsLapSum = 0;
  let centralCount = 0;
  for (let y = 1; y < size - 1; y++) {
    const up = (y - 1) * size;
    const mid = y * size;
    const down = (y + 1) * size;
    for (let x = 1; x < size - 1; x++) {
      const gx = -luminance[up + x - 1] + luminance[up + x + 1] - 2 * luminance[mid + x - 1] + 2 * luminance[mid + x + 1] - luminance[down + x - 1] + luminance[down + x + 1];
      const gy = -luminance[up + x - 1] - 2 * luminance[up + x] - luminance[up + x + 1] + luminance[down + x - 1] + 2 * luminance[down + x] + luminance[down + x + 1];
      const grad = Math.sqrt(gx * gx + gy * gy) / 4;
      const idx = mid + x;
      sobelGrad[idx] = grad;
      if (grad > 20) {
        totalEdgeHits++;
      }
      const lap = Math.abs(
        luminance[idx] * -4 + luminance[idx - 1] + luminance[idx + 1] + luminance[up + x] + luminance[down + x]
      );
      absLap[idx] = lap;
      if (x >= 32 && x < size - 32 && y >= 32 && y < size - 32) {
        centralAbsLapSum += lap;
        centralCount++;
      }
    }
  }
  const lumIntegral = buildIntegralImage(luminance, size);
  const hemoIntegral = buildIntegralImage(hemoglobinMap, size);
  const useLesionRoi = roiDomainLesionPixels >= 140;
  const roiMin = 42;
  const roiMax = size - 42;
  let roiCount = 0;
  let roiErythemaSum = 0;
  let roiMelaninSum = 0;
  let roiGradSum = 0;
  let scaleFlakeHits = 0;
  const rVals = [];
  const gVals = [];
  const bVals = [];
  const lumVals = [];
  for (let y = 20; y < size - 20; y++) {
    for (let x = 20; x < size - 20; x++) {
      const idx = y * size + x;
      const inRoi = useLesionRoi ? lesionMask[idx] === 1 : x >= roiMin && x < roiMax && y >= roiMin && y < roiMax;
      if (!inRoi) continue;
      const p = idx * 4;
      const r = rgba[p];
      const g = rgba[p + 1];
      const b = rgba[p + 2];
      const lum = luminance[idx];
      roiCount++;
      roiErythemaSum += erythemaMap[idx];
      roiMelaninSum += melaninMap[idx];
      roiGradSum += sobelGrad[idx];
      rVals.push(r);
      gVals.push(g);
      bVals.push(b);
      lumVals.push(lum);
      const chroma = Math.max(r, g, b) - Math.min(r, g, b);
      const localLum5 = boxMean(lumIntegral, size, x, y, 2);
      const localHemo9 = boxMean(hemoIntegral, size, x, y, 4);
      const isBrightDesat = lum > baseLum + 10 && chroma < 32;
      const isLocalBrightFlake = lum > localLum5 + 12 && lum > 155;
      const nearErythema = localHemo9 > 26 || erythemaMap[idx] > 18;
      if ((isBrightDesat || isLocalBrightFlake) && nearErythema) {
        scaleFlakeHits++;
      }
    }
  }
  const safeRoiCount = Math.max(roiCount, 1);
  const erythemaIndex = clamp013(roiErythemaSum / safeRoiCount / 75);
  const melaninIndex = clamp013(roiMelaninSum / safeRoiCount / 0.78);
  const stdR = computeStdDev(rVals);
  const stdG = computeStdDev(gVals);
  const stdB = computeStdDev(bVals);
  const stdLum = computeStdDev(lumVals);
  const colorSpread = (stdR + stdG + stdB) / 3;
  const colorVariegation = clamp013((0.6 * colorSpread + 0.4 * stdLum) / 36);
  let exposedEdges = 0;
  let borderGradientSum = 0;
  let borderErythemaSum = 0;
  let borderPixelCount = 0;
  let sumX = 0;
  let sumY = 0;
  const boundaryMask = new Uint8Array(totalPixels);
  if (useLesionRoi) {
    for (let y = 1; y < size - 1; y++) {
      for (let x = 1; x < size - 1; x++) {
        const idx = y * size + x;
        if (lesionMask[idx] !== 1) continue;
        sumX += x;
        sumY += y;
        let localExposed = 0;
        if (lesionMask[idx - 1] === 0) localExposed++;
        if (lesionMask[idx + 1] === 0) localExposed++;
        if (lesionMask[idx - size] === 0) localExposed++;
        if (lesionMask[idx + size] === 0) localExposed++;
        if (localExposed > 0) {
          exposedEdges += localExposed;
          boundaryMask[idx] = 1;
          borderPixelCount++;
          const p = idx * 4;
          let maxColorStep = sobelGrad[idx];
          const dirs = [-1, 1, -size, size];
          for (const d of dirs) {
            if (lesionMask[idx + d] === 0) {
              const np = (idx + d) * 4;
              const step = Math.hypot(
                rgba[p] - rgba[np],
                rgba[p + 1] - rgba[np + 1],
                rgba[p + 2] - rgba[np + 2]
              );
              if (step > maxColorStep) maxColorStep = step;
            }
          }
          borderGradientSum += Math.max(sobelGrad[idx], maxColorStep * 0.55);
          borderErythemaSum += Math.max(erythemaMap[idx], hemoglobinMap[idx]);
        }
      }
    }
  }
  const croftonPerimeter = exposedEdges * (Math.PI / 4);
  const isoExcess = useLesionRoi && lesionPixels >= 140 ? Math.max(0, croftonPerimeter * croftonPerimeter / (4 * Math.PI * lesionPixels) - 1) : 0;
  const borderIrregularity = clamp013(isoExcess / 1.8);
  let asymmetryScore = 0;
  if (useLesionRoi) {
    const cx = sumX / lesionPixels;
    const cy = sumY / lesionPixels;
    let shapeXor = 0;
    let toneDiffSum = 0;
    let tonePairCount = 0;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const idx = y * size + x;
        const m = lesionMask[idx];
        const mx = Math.round(2 * cx - x);
        const mh = mx >= 0 && mx < size ? lesionMask[y * size + mx] : 0;
        if (m !== mh) shapeXor++;
        if (m === 1 && mh === 1) {
          toneDiffSum += Math.abs(luminance[idx] - luminance[y * size + mx]);
          tonePairCount++;
        }
        const my = Math.round(2 * cy - y);
        const mv = my >= 0 && my < size ? lesionMask[my * size + x] : 0;
        if (m !== mv) shapeXor++;
        if (m === 1 && mv === 1) {
          toneDiffSum += Math.abs(luminance[idx] - luminance[my * size + x]);
          tonePairCount++;
        }
      }
    }
    const shapeAsymmetry = clamp013(shapeXor / (2 * lesionPixels) / 0.85);
    const toneAsymmetry = tonePairCount > 0 ? clamp013(toneDiffSum / tonePairCount / 36) : 0;
    asymmetryScore = clamp013(0.7 * shapeAsymmetry + 0.3 * toneAsymmetry);
  }
  const textureRoughness = clamp013(roiGradSum / safeRoiCount / 28);
  const scalingScore = clamp013(scaleFlakeHits / safeRoiCount / 0.2);
  const lesionCoverageRatio = clamp013(lesionPixels / totalPixels);
  const biomarkers = {
    erythemaIndex,
    melaninIndex,
    colorVariegation,
    borderIrregularity,
    asymmetryScore,
    textureRoughness,
    scalingScore,
    lesionCoverageRatio
  };
  const interiorPixels = (size - 2) * (size - 2);
  const sobelEdgeDensity = clamp013(totalEdgeHits / interiorPixels / 0.22);
  const microTextureEnergy = clamp013(centralAbsLapSum / Math.max(centralCount, 1) / 30);
  const dogScore = new Float32Array(totalPixels);
  for (let y = 16; y < size - 16; y++) {
    for (let x = 16; x < size - 16; x++) {
      const idx = y * size + x;
      const h5 = boxMean(hemoIntegral, size, x, y, 2);
      const h9 = boxMean(hemoIntegral, size, x, y, 4);
      const l5 = boxMean(lumIntegral, size, x, y, 2);
      const l9 = boxMean(lumIntegral, size, x, y, 4);
      const redPeak = Math.max(0, h5 - h9);
      const p = idx * 4;
      const chroma = Math.max(rgba[p], rgba[p + 1], rgba[p + 2]) - Math.min(rgba[p], rgba[p + 1], rgba[p + 2]);
      const isSilveryScale = luminance[idx] > 210 && chroma < 32;
      const pustulePeak = h9 > 24 && !isSilveryScale ? Math.max(0, l5 - l9) : 0;
      dogScore[idx] = redPeak + 0.6 * pustulePeak;
    }
  }
  let papulePeaks = 0;
  for (let y = 18; y < size - 18; y++) {
    for (let x = 18; x < size - 18; x++) {
      const idx = y * size + x;
      const val = dogScore[idx];
      if (val < 6.5) continue;
      let isLocalMax = true;
      for (let dy = -2; dy <= 2 && isLocalMax; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          if (dx === 0 && dy === 0) continue;
          if (dogScore[(y + dy) * size + (x + dx)] > val) {
            isLocalMax = false;
            break;
          }
        }
      }
      if (isLocalMax) papulePeaks++;
    }
  }
  const papulePustuleScore = clamp013(papulePeaks / 14);
  let eWeightSum = 0;
  let exSum = 0;
  let eySum = 0;
  for (let y = 20; y < size - 20; y++) {
    for (let x = 20; x < size - 20; x++) {
      const idx = y * size + x;
      const w = Math.max(0, erythemaMap[idx] - 10);
      if (w > 0) {
        eWeightSum += w;
        exSum += x * w;
        eySum += y * w;
      }
    }
  }
  let annularRingScore = 0;
  if (eWeightSum > 2500) {
    const ecx = exSum / eWeightSum;
    const ecy = eySum / eWeightSum;
    const numBins = 20;
    const binWidth = 5;
    const binSum = new Float64Array(numBins);
    const binCount = new Int32Array(numBins);
    for (let y = 8; y < size - 8; y++) {
      for (let x = 8; x < size - 8; x++) {
        const dist = Math.hypot(x - ecx, y - ecy);
        const bin = Math.floor(dist / binWidth);
        if (bin >= 0 && bin < numBins) {
          binSum[bin] += erythemaMap[y * size + x];
          binCount[bin]++;
        }
      }
    }
    const binMean = new Float64Array(numBins);
    for (let b = 0; b < numBins; b++) {
      binMean[b] = binCount[b] > 0 ? binSum[b] / binCount[b] : 0;
    }
    let bPeak = 3;
    let peakVal = -1;
    for (let b = 3; b < numBins - 2; b++) {
      if (binMean[b] > peakVal) {
        peakVal = binMean[b];
        bPeak = b;
      }
    }
    const coreEnd = Math.max(1, Math.floor(bPeak * 0.45));
    let coreSum = 0;
    for (let b = 0; b < coreEnd; b++) coreSum += binMean[b];
    const meanCore = coreSum / coreEnd;
    let outerSum = 0;
    let outerBins = 0;
    for (let b = bPeak + 3; b < Math.min(numBins, bPeak + 6); b++) {
      outerSum += binMean[b];
      outerBins++;
    }
    const meanOuter = outerBins > 0 ? outerSum / outerBins : 0;
    const innerDrop = Math.max(0, peakVal - meanCore);
    const outerDrop = Math.max(0, peakVal - meanOuter);
    const minDrop = Math.min(innerDrop, outerDrop);
    if (minDrop > 8) {
      const peakRadius = (bPeak + 0.5) * binWidth;
      const sectorSum = new Float64Array(8);
      const sectorCount = new Int32Array(8);
      for (let y = 8; y < size - 8; y++) {
        for (let x = 8; x < size - 8; x++) {
          const dist = Math.hypot(x - ecx, y - ecy);
          if (Math.abs(dist - peakRadius) <= 7) {
            const angle = Math.atan2(y - ecy, x - ecx) + Math.PI;
            const sector = Math.min(7, Math.floor(angle / (2 * Math.PI) * 8));
            sectorSum[sector] += erythemaMap[y * size + x];
            sectorCount[sector]++;
          }
        }
      }
      let activeSectors = 0;
      for (let s = 0; s < 8; s++) {
        const sMean = sectorCount[s] > 0 ? sectorSum[s] / sectorCount[s] : 0;
        if (sMean > meanCore + 8) activeSectors++;
      }
      const angularCoverage = clamp013(activeSectors / 7);
      annularRingScore = clamp013(minDrop / 45 * angularCoverage);
    }
  }
  let plaqueSharpness = 0;
  if (useLesionRoi && borderPixelCount > 0) {
    const meanBorderGrad = borderGradientSum / borderPixelCount;
    const meanBorderEryth = borderErythemaSum / borderPixelCount;
    const erythGate = clamp013((meanBorderEryth - 8) / 42);
    plaqueSharpness = clamp013(meanBorderGrad / 28 * (0.25 + 0.75 * erythGate));
  }
  const patches = [];
  const patchPixels = PATCH_SIZE * PATCH_SIZE;
  let flushedPatchCount = 0;
  const patchHemoMeans = [];
  for (let row = 0; row < PATCH_GRID_SIZE; row++) {
    for (let col = 0; col < PATCH_GRID_SIZE; col++) {
      let pEryth = 0;
      let pHemo = 0;
      let pMel = 0;
      let pGrad = 0;
      let pLesion = 0;
      let pBorder = 0;
      const yStart = row * PATCH_SIZE;
      const xStart = col * PATCH_SIZE;
      for (let dy = 0; dy < PATCH_SIZE; dy++) {
        const y = yStart + dy;
        for (let dx = 0; dx < PATCH_SIZE; dx++) {
          const x = xStart + dx;
          const idx = y * size + x;
          pEryth += erythemaMap[idx];
          pHemo += hemoglobinMap[idx];
          pMel += melaninMap[idx];
          pGrad += sobelGrad[idx];
          if (lesionMask[idx] === 1) pLesion++;
          if (boundaryMask[idx] === 1) pBorder++;
        }
      }
      const hemoMean = pHemo / patchPixels;
      patchHemoMeans.push(hemoMean);
      if (hemoMean > 24) {
        flushedPatchCount++;
      }
      const normEryth = clamp013(Math.max(pEryth / patchPixels / 65, (hemoMean - 10) / 65));
      const normPigment = clamp013(pMel / patchPixels / 0.65);
      const normTexture = clamp013(pGrad / patchPixels / 26);
      const lesionFraction = clamp013(pLesion / patchPixels);
      const borderActivity = clamp013(pBorder / (PATCH_SIZE * 2.5));
      const distFromGridCenter = Math.hypot(row - 1.5, col - 1.5);
      const centerPrior = clamp013(1 - distFromGridCenter / 2.2);
      patches.push({
        row,
        col,
        erythema: normEryth,
        pigmentation: normPigment,
        texture: normTexture,
        lesionFraction,
        borderActivity,
        hemoNorm: clamp013((hemoMean - 8) / 70),
        centerPrior
      });
    }
  }
  const patchHemoStd = computeStdDev(patchHemoMeans);
  const uniformityFactor = clamp013(1 - patchHemoStd / 45);
  const flushExtent = clamp013(flushedPatchCount / 14);
  const focalExclusion = clamp013(1 - plaqueSharpness * 0.45 - annularRingScore * 0.45);
  const diffuseFlushScore = clamp013(flushExtent * uniformityFactor * focalExclusion);
  const cnnLocal = {
    sobelEdgeDensity,
    microTextureEnergy,
    papulePustuleScore,
    annularRingScore,
    plaqueSharpness,
    diffuseFlushScore
  };
  const q = [0, 0, 0, 0, 0];
  let salienceSum = 0;
  for (const p of patches) {
    const salience = 0.35 * p.lesionFraction + 0.25 * p.erythema + 0.2 * p.pigmentation + 0.12 * p.texture + 0.08 * p.borderActivity + 1e-4;
    salienceSum += salience;
    q[0] += salience * p.erythema;
    q[1] += salience * p.pigmentation;
    q[2] += salience * p.texture;
    q[3] += salience * p.lesionFraction;
    q[4] += salience * p.borderActivity;
  }
  for (let k = 0; k < q.length; k++) {
    q[k] /= salienceSum;
  }
  const qNorm = Math.hypot(q[0], q[1], q[2], q[3], q[4]) || 1;
  const rawLogits = patches.map((p) => {
    const v = [p.erythema, p.pigmentation, p.texture, p.lesionFraction, p.borderActivity];
    const vNorm = Math.hypot(v[0], v[1], v[2], v[3], v[4]) || 1;
    const cosineSim = (v[0] * q[0] + v[1] * q[1] + v[2] * q[2] + v[3] * q[3] + v[4] * q[4]) / (vNorm * qNorm);
    const directSalience = 0.4 * p.lesionFraction + 0.25 * p.erythema + 0.2 * p.pigmentation + 0.1 * p.texture + 0.05 * p.borderActivity;
    const dataDriven = 0.55 * directSalience + 0.45 * cosineSim * Math.min(1, vNorm);
    const combined = 0.85 * dataDriven + 0.15 * p.centerPrior;
    return combined * 6.5;
  });
  const maxLogit = Math.max(...rawLogits);
  const exps = rawLogits.map((l) => Math.exp(l - maxLogit));
  const expSum = exps.reduce((acc, val) => acc + val, 0) || 1;
  const cells = [];
  const grid = Array.from(
    { length: PATCH_GRID_SIZE },
    () => new Array(PATCH_GRID_SIZE).fill(0)
  );
  for (let i = 0; i < patches.length; i++) {
    const p = patches[i];
    const weight = clamp013(exps[i] / expSum);
    let dominantSignal = "Baseline Skin";
    const hasSignificantActivity = p.lesionFraction >= 0.04 || p.erythema >= 0.18 || p.pigmentation >= 0.18 || p.texture >= 0.22 || p.borderActivity >= 0.15;
    if (hasSignificantActivity) {
      const candidates = [
        ["Erythema & Inflammation", p.erythema],
        ["Pigment / Melanin", p.pigmentation],
        ["Texture & Scaling", p.texture],
        ["Border Activity", p.borderActivity * 1.1]
      ];
      candidates.sort((a, b) => b[1] - a[1]);
      dominantSignal = candidates[0][0];
    }
    cells.push({
      row: p.row,
      col: p.col,
      weight,
      erythema: p.erythema,
      pigmentation: p.pigmentation,
      texture: p.texture,
      lesionFraction: p.lesionFraction,
      dominantSignal
    });
    grid[p.row][p.col] = weight;
  }
  const sortedWeights = cells.map((c) => c.weight).sort((a, b) => b - a);
  const focalConcentration = clamp013(
    sortedWeights[0] + sortedWeights[1] + sortedWeights[2] + sortedWeights[3]
  );
  const maxPatchWeight = clamp013(sortedWeights[0]);
  let entropy = 0;
  for (const w of sortedWeights) {
    if (w > 1e-12) {
      entropy -= w * Math.log(w);
    }
  }
  const globalDispersion = clamp013(entropy / Math.log(16));
  const vitAttention = {
    gridSize: PATCH_GRID_SIZE,
    cells,
    grid,
    focalConcentration,
    globalDispersion,
    maxPatchWeight
  };
  return {
    biomarkers,
    cnnLocal,
    vitAttention
  };
}

// server/engine/screenPipeline.ts
function runScreeningPipeline(imageBuffer, rawSymptoms) {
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
    classification.uncertainty
  );
  const result = {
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
      height: TARGET_SIZE
    }
  };
  return ScreeningResultSchema.parse(result);
}

// server/fixtures/clinicalSamples.ts
import { PNG as PNG3 } from "pngjs";
var SAMPLE_WIDTH = 224;
var SAMPLE_HEIGHT = 224;
function clampByte(value) {
  return value < 0 ? 0 : value > 255 ? 255 : Math.round(value);
}
function hashTexture(x, y) {
  const n = (x * 73 + y * 139 ^ x * 19 - y * 41) & 15;
  return n - 7;
}
function naturalSkinPixel(x, y) {
  const shade = Math.sin(x / 36) * 14 + Math.cos(y / 34) * 13;
  const micro = hashTexture(x, y) * 1.1;
  return [
    clampByte(212 + shade + micro),
    clampByte(168 + shade * 0.85 + micro * 0.9),
    clampByte(138 + shade * 0.75 + micro * 0.8)
  ];
}
function encodePng224(pixelAt) {
  const png = new PNG3({ width: SAMPLE_WIDTH, height: SAMPLE_HEIGHT });
  for (let y = 0; y < SAMPLE_HEIGHT; y++) {
    for (let x = 0; x < SAMPLE_WIDTH; x++) {
      const idx = (y * SAMPLE_WIDTH + x) * 4;
      const [r, g, b] = pixelAt(x, y);
      png.data[idx] = r;
      png.data[idx + 1] = g;
      png.data[idx + 2] = b;
      png.data[idx + 3] = 255;
    }
  }
  return PNG3.sync.write(png);
}
var ACNE_PAPULES = [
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
  { cx: 132, cy: 118, pustule: false }
];
var SAMPLE_BLUEPRINTS = [
  {
    id: "eczema",
    title: "Eczema (Atopic Patchy Flare)",
    description: "Multi-patch feathered erythematous plaques with dry micro-roughness, scattered flakes, and chronic pruritus.",
    expectedCondition: "eczema",
    qualityExpectation: "clear",
    suggestedSymptoms: {
      itching: 9,
      redness: 6,
      pain: 1,
      swelling: 2,
      duration: "chronic_months"
    },
    pixelAt: (x, y) => {
      const [baseR, baseG, baseB] = naturalSkinPixel(x, y);
      const dx = x - 110;
      const dy = y - 114;
      const theta = Math.atan2(dy, dx);
      const wavy = 1 + 0.16 * Math.sin(3 * theta) + 0.1 * Math.cos(5 * theta);
      const dist = Math.hypot(dx / (58 * wavy), dy / (48 * wavy));
      const weight = Math.max(0, Math.min(1, (1.15 - dist) / 0.45));
      if (weight > 0.02) {
        const rough = hashTexture(x, y) * 3.6;
        const microCrease = Math.sin(x * 0.55) * Math.cos(y * 0.55) * 14;
        const targetR = 198 + rough + microCrease * 0.5;
        const targetG = 114 + rough * 0.8 + microCrease * 0.4;
        const targetB = 104 + rough * 0.7 + microCrease * 0.3;
        return [
          clampByte(baseR * (1 - weight) + targetR * weight),
          clampByte(baseG * (1 - weight) + targetG * weight),
          clampByte(baseB * (1 - weight) + targetB * weight)
        ];
      }
      return [baseR, baseG, baseB];
    }
  },
  {
    id: "psoriasis",
    title: "Psoriasis (Well-Demarcated Scaled Plaque)",
    description: "Sharply demarcated central erythematous plaque topped with bright silvery-white keratotic scales.",
    expectedCondition: "psoriasis",
    qualityExpectation: "clear",
    suggestedSymptoms: {
      itching: 5,
      redness: 7,
      pain: 1,
      swelling: 2,
      duration: "chronic_months"
    },
    pixelAt: (x, y) => {
      const dx = x - 112;
      const dy = y - 112;
      const normDist = dx * dx / (46 * 46) + dy * dy / (38 * 38);
      if (normDist <= 1) {
        const micro = hashTexture(x, y);
        const isScaleFleck = Math.sin(x * 0.34 + y * 0.14) * Math.cos(y * 0.32 - x * 0.11) > 0.24;
        if (isScaleFleck) {
          return [
            clampByte(236 + micro * 0.4),
            clampByte(234 + micro * 0.4),
            clampByte(232 + micro * 0.4)
          ];
        }
        return [
          clampByte(214 + micro * 0.6),
          clampByte(74 + micro * 0.6),
          clampByte(72 + micro * 0.5)
        ];
      }
      return naturalSkinPixel(x, y);
    }
  },
  {
    id: "acne",
    title: "Acne Vulgaris (Papules & Pustules)",
    description: "Discrete multi-focal erythematous papules and pale central pustules with localized tenderness.",
    expectedCondition: "acne",
    qualityExpectation: "clear",
    suggestedSymptoms: {
      itching: 1,
      redness: 7,
      pain: 6,
      swelling: 5,
      duration: "weeks"
    },
    pixelAt: (x, y) => {
      const micro = hashTexture(x, y);
      for (const papule of ACNE_PAPULES) {
        const dist = Math.hypot(x - papule.cx, y - papule.cy);
        if (dist <= 4.4) {
          if (papule.pustule && dist <= 1.7) {
            return [
              clampByte(218 + micro * 0.4),
              clampByte(148 + micro * 0.4),
              clampByte(128 + micro * 0.4)
            ];
          }
          return [
            clampByte(218 + micro * 0.6),
            clampByte(72 + micro * 0.5),
            clampByte(70 + micro * 0.5)
          ];
        }
      }
      return naturalSkinPixel(x, y);
    }
  },
  {
    id: "tinea",
    title: "Tinea (Annular Ring-Shaped Lesion)",
    description: "Active erythematous annular rim with relatively clearer central skin and sub-acute itching.",
    expectedCondition: "tinea",
    qualityExpectation: "clear",
    suggestedSymptoms: {
      itching: 8,
      redness: 6,
      pain: 1,
      swelling: 1,
      duration: "weeks"
    },
    pixelAt: (x, y) => {
      const dist = Math.hypot(x - 112, y - 112);
      const micro = hashTexture(x, y);
      if (dist >= 28 && dist <= 46) {
        return [
          clampByte(216 + micro * 0.9),
          clampByte(82 + micro * 0.8),
          clampByte(78 + micro * 0.7)
        ];
      }
      if (dist < 28) {
        return [
          clampByte(208 + micro * 0.7),
          clampByte(158 + micro * 0.7),
          clampByte(130 + micro * 0.6)
        ];
      }
      return naturalSkinPixel(x, y);
    }
  },
  {
    id: "urticaria_contact",
    title: "Urticaria / Acute Contact Dermatitis",
    description: "Broad uniform diffuse erythematous flush without scaling, paired with acute swelling and intense itching.",
    expectedCondition: "urticaria_contact",
    qualityExpectation: "clear",
    suggestedSymptoms: {
      itching: 9,
      redness: 8,
      pain: 2,
      swelling: 7,
      duration: "acute_days"
    },
    pixelAt: (x, y) => {
      const shade = Math.sin(x / 36) * 18 + Math.cos(y / 34) * 18;
      const micro = hashTexture(x, y) * 1.1;
      return [
        clampByte(218 + shade + micro),
        clampByte(116 + shade * 0.78 + micro * 0.8),
        clampByte(112 + shade * 0.75 + micro * 0.8)
      ];
    }
  },
  {
    id: "pigmented_lesion",
    title: "Pigmented Lesion (ABCDE Evaluation)",
    description: "Asymmetric, irregular-border multi-tonal brown/tan pigmented lesion triggering ABCDE prompt triage.",
    expectedCondition: "pigmented_lesion",
    qualityExpectation: "clear",
    suggestedSymptoms: {
      itching: 0,
      redness: 0,
      pain: 0,
      swelling: 0,
      duration: "chronic_months"
    },
    pixelAt: (x, y) => {
      const dx = x - 106;
      const dy = y - 116;
      const dist = Math.hypot(dx, dy);
      const theta = Math.atan2(dy, dx);
      const radiusLimit = 36 + 14 * Math.cos(theta) + 10 * Math.sin(2 * theta) + 8 * Math.cos(5 * theta) + 5 * Math.sin(7 * theta);
      if (dist < radiusLimit) {
        const micro = hashTexture(x, y);
        if (dx < 2 && dy < 10 && dist < radiusLimit * 0.52) {
          return [
            clampByte(56 + micro),
            clampByte(37 + micro * 0.8),
            clampByte(26 + micro * 0.6)
          ];
        }
        if (dist < radiusLimit * 0.74) {
          return [
            clampByte(106 + micro),
            clampByte(70 + micro * 0.8),
            clampByte(45 + micro * 0.6)
          ];
        }
        return [
          clampByte(154 + micro),
          clampByte(110 + micro * 0.8),
          clampByte(74 + micro * 0.6)
        ];
      }
      return naturalSkinPixel(x, y);
    }
  },
  {
    id: "healthy",
    title: "Healthy / Baseline Intact Skin",
    description: "Intact balanced skin tone with subtle natural lighting gradient, fine micro-texture, and no active lesions.",
    expectedCondition: "healthy",
    qualityExpectation: "clear",
    suggestedSymptoms: {
      itching: 0,
      redness: 0,
      pain: 0,
      swelling: 0,
      duration: "acute_days"
    },
    pixelAt: (x, y) => naturalSkinPixel(x, y)
  },
  {
    id: "low_quality_blurry_dark",
    title: "Low-Quality Sample (Blurry & Underexposed)",
    description: "Intentionally dark, out-of-focus, low-contrast capture demonstrating the pre-screening quality gate and uncertainty alert.",
    expectedCondition: null,
    qualityExpectation: "low_quality",
    suggestedSymptoms: {
      itching: 4,
      redness: 5,
      pain: 1,
      swelling: 1,
      duration: "weeks"
    },
    pixelAt: (x, y) => {
      const dx = x - 112;
      const dy = y - 112;
      const blend = Math.exp(-(dx * dx + dy * dy) / (2 * 44 * 44));
      return [
        clampByte(24 + 14 * blend),
        clampByte(17 + 9 * blend),
        clampByte(14 + 7 * blend)
      ];
    }
  }
];
var sampleEntries = SAMPLE_BLUEPRINTS.map((blueprint) => {
  const buffer = encodePng224(blueprint.pixelAt);
  const sample = ClinicalSampleSchema.parse({
    id: blueprint.id,
    title: blueprint.title,
    description: blueprint.description,
    expectedCondition: blueprint.expectedCondition,
    qualityExpectation: blueprint.qualityExpectation,
    suggestedSymptoms: blueprint.suggestedSymptoms,
    mimeType: "image/png",
    width: SAMPLE_WIDTH,
    height: SAMPLE_HEIGHT,
    dataUrl: `data:image/png;base64,${buffer.toString("base64")}`
  });
  return { sample, buffer };
});
var sampleById = new Map(
  sampleEntries.map((entry) => [entry.sample.id, entry])
);
var CLINICAL_SAMPLES = Object.freeze(
  sampleEntries.map((entry) => entry.sample)
);

// server/app.ts
var MAX_IMAGE_BYTES = 10 * 1024 * 1024;
var SERVICE_NAME = "skincare-ai-screening";
var SERVICE_VERSION = "1.0.0";
var MODEL_NAME = "Hybrid-CNN-ViT-Multimodal-v1";
var ALLOWED_IMAGE_MIMES = /* @__PURE__ */ new Set(["image/png", "image/jpeg", "image/jpg"]);
var STRICT_BASE64_RE = /^[A-Za-z0-9+/]+={0,2}$/;
var DATA_URL_BASE64_RE = /^data:([^;,]+);base64,(.*)$/is;
function sendError(res, status, error, code, message, details) {
  const payload = details !== void 0 ? { error, code, message, details } : { error, code, message };
  res.status(status).json(payload);
}
function parseNumericFormField(value) {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed.length > 0 ? Number(trimmed) : void 0;
  }
  return value;
}
function resolveStaticDir(staticDirOption) {
  if (staticDirOption === false) {
    return null;
  }
  if (typeof staticDirOption === "string") {
    const resolvedCustom = path.resolve(staticDirOption);
    return fs.existsSync(path.join(resolvedCustom, "index.html")) ? resolvedCustom : null;
  }
  const projectRoot = fileURLToPath(new URL("..", import.meta.url));
  const candidates = [
    path.join(projectRoot, "dist", "client"),
    path.join(projectRoot, "client", "dist")
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(path.join(candidate, "index.html"))) {
      return candidate;
    }
  }
  return null;
}
function handlePipelineError(res, next, err) {
  if (err instanceof ImageDecodeError) {
    if (err.code === "UNSUPPORTED_FORMAT") {
      sendError(res, 415, "Unsupported Media Type", "UNSUPPORTED_MEDIA_TYPE", err.message);
      return;
    }
    sendError(res, 400, "Bad Request", "INVALID_IMAGE", err.message);
    return;
  }
  if (err instanceof ZodError) {
    sendError(
      res,
      400,
      "Bad Request",
      "VALIDATION_ERROR",
      "Invalid screening input parameters.",
      err.flatten()
    );
    return;
  }
  next(err);
}
function createApp(options = {}) {
  const app2 = express();
  app2.disable("x-powered-by");
  app2.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    next();
  });
  const allowedOriginsEnv = (process.env.ALLOWED_ORIGINS ?? "").split(",").map((o) => o.trim()).filter(Boolean);
  const vercelOrigins = new Set(
    [
      process.env.VERCEL_URL,
      process.env.VERCEL_BRANCH_URL,
      process.env.VERCEL_PROJECT_PRODUCTION_URL
    ].filter((host) => Boolean(host && host.trim())).map((host) => `https://${host.trim()}`)
  );
  app2.use(
    cors((req, callback) => {
      const origin = req.headers.origin;
      if (!origin) {
        callback(null, { origin: true });
        return;
      }
      if (allowedOriginsEnv.includes(origin) || vercelOrigins.has(origin)) {
        callback(null, { origin: true });
        return;
      }
      const forwardedHost = req.headers["x-forwarded-host"];
      const rawHost = Array.isArray(forwardedHost) ? forwardedHost[0] : forwardedHost ?? req.headers.host;
      if (typeof rawHost === "string" && rawHost.trim().length > 0 && (origin === `https://${rawHost.trim()}` || origin === `http://${rawHost.trim()}`)) {
        callback(null, { origin: true });
        return;
      }
      if (allowedOriginsEnv.length > 0) {
        callback(null, { origin: false });
        return;
      }
      const isLocalOrigin = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);
      callback(null, { origin: isLocalOrigin });
    })
  );
  app2.use(express.json({ limit: "15mb" }));
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: MAX_IMAGE_BYTES,
      files: 1
    }
  });
  const uploadFields = upload.fields([
    { name: "image", maxCount: 1 },
    { name: "file", maxCount: 1 }
  ]);
  const runMultipartUpload = (req, res) => new Promise((resolve, reject) => {
    uploadFields(req, res, (err) => {
      if (err) {
        reject(err);
        return;
      }
      resolve();
    });
  });
  app2.get("/api/health", (_req, res) => {
    const body = {
      status: "ok",
      service: SERVICE_NAME,
      version: SERVICE_VERSION,
      model: MODEL_NAME,
      ieeeReference: IEEE_2026_COMPARISON.doi,
      conditionCount: CONDITION_CATALOG.length,
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    };
    res.status(200).json(body);
  });
  app2.get("/api/conditions", (_req, res) => {
    const body = {
      conditions: CONDITION_CATALOG,
      ieeeComparison: IEEE_2026_COMPARISON,
      disclaimer: MEDICAL_DISCLAIMER
    };
    res.status(200).json(body);
  });
  app2.get("/api/samples", (_req, res) => {
    const body = {
      samples: [...CLINICAL_SAMPLES]
    };
    res.status(200).json(body);
  });
  app2.post("/api/screen", async (req, res, next) => {
    if (req.is("multipart/form-data")) {
      try {
        await runMultipartUpload(req, res);
      } catch (err) {
        next(err);
        return;
      }
      const files = req.files;
      const file = files?.image?.[0] ?? files?.file?.[0];
      if (!file) {
        sendError(
          res,
          400,
          "Bad Request",
          "MISSING_IMAGE",
          'Multipart request must include an image file under field "image" or "file".'
        );
        return;
      }
      const mime = file.mimetype?.trim().toLowerCase() ?? "";
      if (mime !== "" && mime !== "application/octet-stream" && !ALLOWED_IMAGE_MIMES.has(mime)) {
        sendError(
          res,
          415,
          "Unsupported Media Type",
          "UNSUPPORTED_MEDIA_TYPE",
          `Unsupported image MIME type "${file.mimetype}". Only PNG and JPEG images are accepted.`
        );
        return;
      }
      const body = req.body;
      let rawSymptoms;
      if (body?.symptoms !== void 0) {
        if (typeof body.symptoms === "string") {
          const trimmed = body.symptoms.trim();
          if (trimmed.length === 0) {
            sendError(
              res,
              400,
              "Bad Request",
              "INVALID_SYMPTOMS_JSON",
              'The "symptoms" field must be non-empty JSON.'
            );
            return;
          }
          try {
            rawSymptoms = JSON.parse(trimmed);
          } catch {
            sendError(
              res,
              400,
              "Bad Request",
              "INVALID_SYMPTOMS_JSON",
              'The "symptoms" field contains invalid JSON.'
            );
            return;
          }
        } else {
          rawSymptoms = body.symptoms;
        }
      } else {
        rawSymptoms = {
          itching: parseNumericFormField(body?.itching),
          redness: parseNumericFormField(body?.redness),
          pain: parseNumericFormField(body?.pain),
          swelling: parseNumericFormField(body?.swelling),
          duration: body?.duration
        };
      }
      const parsedSymptoms = SymptomInputSchema.safeParse(rawSymptoms);
      if (!parsedSymptoms.success) {
        sendError(
          res,
          400,
          "Bad Request",
          "VALIDATION_ERROR",
          "Invalid symptom input values.",
          parsedSymptoms.error.flatten()
        );
        return;
      }
      try {
        const result = runScreeningPipeline(file.buffer, parsedSymptoms.data);
        res.status(200).json(result);
      } catch (err) {
        handlePipelineError(res, next, err);
      }
      return;
    }
    if (req.is("application/json")) {
      const parsedRequest = ScreeningRequestSchema.safeParse(req.body);
      if (!parsedRequest.success) {
        sendError(
          res,
          400,
          "Bad Request",
          "VALIDATION_ERROR",
          "Invalid JSON screening request payload.",
          parsedRequest.error.flatten()
        );
        return;
      }
      let base64Payload = parsedRequest.data.imageBase64;
      if (/^data:/i.test(base64Payload)) {
        const dataUrlMatch = DATA_URL_BASE64_RE.exec(base64Payload);
        if (!dataUrlMatch) {
          sendError(
            res,
            400,
            "Bad Request",
            "INVALID_BASE64",
            "Malformed data URL; expected data:image/png;base64,... or data:image/jpeg;base64,..."
          );
          return;
        }
        const declaredMime = dataUrlMatch[1].trim().toLowerCase();
        if (!ALLOWED_IMAGE_MIMES.has(declaredMime)) {
          sendError(
            res,
            415,
            "Unsupported Media Type",
            "UNSUPPORTED_MEDIA_TYPE",
            `Unsupported data URL MIME type "${declaredMime}". Only PNG and JPEG images are accepted.`
          );
          return;
        }
        base64Payload = dataUrlMatch[2];
      }
      const sanitizedBase64 = base64Payload.replace(/\s+/g, "");
      if (sanitizedBase64.length === 0 || sanitizedBase64.length % 4 !== 0 || !STRICT_BASE64_RE.test(sanitizedBase64)) {
        sendError(
          res,
          400,
          "Bad Request",
          "INVALID_BASE64",
          "Image payload must be valid non-empty base64-encoded PNG or JPEG data."
        );
        return;
      }
      const imageBuffer = Buffer.from(sanitizedBase64, "base64");
      if (imageBuffer.length === 0) {
        sendError(
          res,
          400,
          "Bad Request",
          "EMPTY_IMAGE",
          "Decoded image buffer is empty."
        );
        return;
      }
      if (imageBuffer.length > MAX_IMAGE_BYTES) {
        sendError(
          res,
          413,
          "Payload Too Large",
          "PAYLOAD_TOO_LARGE",
          `Decoded image exceeds maximum allowed size of ${MAX_IMAGE_BYTES} bytes.`
        );
        return;
      }
      try {
        const result = runScreeningPipeline(imageBuffer, parsedRequest.data.symptoms);
        res.status(200).json(result);
      } catch (err) {
        handlePipelineError(res, next, err);
      }
      return;
    }
    sendError(
      res,
      415,
      "Unsupported Media Type",
      "UNSUPPORTED_MEDIA_TYPE",
      "Content-Type must be multipart/form-data or application/json."
    );
  });
  app2.use("/api", (_req, res) => {
    sendError(
      res,
      404,
      "Not Found",
      "API_NOT_FOUND",
      "The requested API route was not found."
    );
  });
  const resolvedStaticDir = resolveStaticDir(options.staticDir);
  if (resolvedStaticDir && (process.env.NODE_ENV === "production" || typeof options.staticDir === "string")) {
    app2.use(express.static(resolvedStaticDir));
    app2.get("*", (req, res, next) => {
      if (req.path === "/api" || req.path.startsWith("/api/")) {
        next();
        return;
      }
      res.sendFile(path.join(resolvedStaticDir, "index.html"));
    });
  }
  app2.use((err, _req, res, _next) => {
    if (err instanceof multer.MulterError) {
      if (err.code === "LIMIT_FILE_SIZE") {
        sendError(
          res,
          413,
          "Payload Too Large",
          "PAYLOAD_TOO_LARGE",
          `Uploaded image exceeds maximum allowed size of ${MAX_IMAGE_BYTES} bytes.`
        );
        return;
      }
      sendError(
        res,
        400,
        "Bad Request",
        "UPLOAD_ERROR",
        err.message || "Invalid multipart upload request."
      );
      return;
    }
    if (err instanceof SyntaxError && "body" in err) {
      sendError(
        res,
        400,
        "Bad Request",
        "INVALID_JSON",
        "Request body contains malformed JSON."
      );
      return;
    }
    if (typeof err === "object" && err !== null && ("type" in err && err.type === "entity.too.large" || "status" in err && err.status === 413 || "statusCode" in err && err.statusCode === 413)) {
      sendError(
        res,
        413,
        "Payload Too Large",
        "PAYLOAD_TOO_LARGE",
        "Request body exceeds the maximum allowed size."
      );
      return;
    }
    sendError(
      res,
      500,
      "Internal Server Error",
      "INTERNAL_ERROR",
      "An unexpected server error occurred while processing the request."
    );
  });
  return app2;
}

// server/vercelHandler.ts
var app = createApp({ staticDir: false });
function handler(req, res) {
  app(req, res);
}
export {
  handler as default
};
