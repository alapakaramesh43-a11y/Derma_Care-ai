---
phase: 1
plan: 03
wave: 3
depends_on: ["01", "02"]
files_modified:
  - server/engine/classifier.ts
  - server/engine/recommendations.ts
  - server/engine/screenPipeline.ts
  - server/engine/__tests__/screeningEngine.test.ts
autonomous: true
gap_closure: false

must_haves:
  truths:
    - "Multimodal classifier fuses visual biomarkers, CNN-local activations, ViT 4x4 spatial attention, and 5-symptom inputs across all 7 skin screening classes with probabilities summing to 1.0"
    - "Uncertainty calibration computes normalized Shannon entropy, top-2 margin, and modality agreement, explicitly flagging low-quality, ambiguous, or symptom-conflicting cases"
    - "Personalized knowledge engine adapts AM/PM skin-care routines, nutrition guidance, red flags, and triage urgency to both predicted condition and symptom severity"
    - "End-to-end runScreeningPipeline turns real PNG/JPEG buffers and validated SymptomInput into schema-valid ScreeningResult objects containing the medical disclaimer and 2026 IEEE base paper comparison"
  artifacts:
    - "server/engine/classifier.ts"
    - "server/engine/recommendations.ts"
    - "server/engine/screenPipeline.ts"
    - "server/engine/__tests__/screeningEngine.test.ts"
  key_links:
    - "server/engine/screenPipeline.ts orchestrates Plan 1.2 CV modules (imageDecoder, preprocess, qualityGate, visualFeatures) with Plan 1.3 classifier and recommendations"
    - "server/engine/screenPipeline.ts validates input via SymptomInputSchema and output via ScreeningResultSchema from shared/schemas.ts"
    - "screeningEngine.test.ts verifies end-to-end screening from synthetic PNG/JPEG buffers across distinct conditions, symptom shifts, uncertainty flagging, and care/triage adaptations"
---

# Plan 1.3: Multimodal Symptom Fusion, Uncertainty Calibration, Care/Triage Knowledge Engine & End-to-End Tests

## Objective
Implement the multimodal classification engine fusing Hybrid CNN-local + ViT 4×4 patch visual features with weighted user symptoms (`itching`, `redness`, `pain`, `swelling`, `duration`), add calibrated confidence and Shannon-entropy/margin uncertainty flagging, build the personalized skin-care, nutrition, triage, and 2026 IEEE base-paper knowledge engine, wire `runScreeningPipeline`, and verify everything end-to-end with Vitest.

Purpose: Complete the core Phase 1 screening intelligence addressing REQ-03, REQ-04, REQ-05, and REQ-06 so Phase 2 can expose Express routes over a fully verified engine.
Output: `classifier.ts`, `recommendations.ts`, `screenPipeline.ts`, and passing `screeningEngine.test.ts`.

## Context
Load these files for context:
- .gsd/SPEC.md
- .gsd/ROADMAP.md
- .gsd/REQUIREMENTS.md
- .gsd/DECISIONS.md
- shared/types.ts
- shared/schemas.ts
- server/engine/visualFeatures.ts
- server/engine/qualityGate.ts

## Tasks

<task type="auto">
  <name>Implement multimodal 7-class fusion classifier, feature attribution, and uncertainty calibration</name>
  <files>
    server/engine/classifier.ts
  </files>
  <action>
    Create `server/engine/classifier.ts` exporting `ClassificationOutput` and `classifyMultimodal(visual: VisualFeatures, quality: ImageQualityReport, symptoms: SymptomInput): ClassificationOutput`.

    Steps:
    1. Normalize the 5-symptom clinical vector:
       - `sItch = clamp(symptoms.itching / 10)`, `sRed = clamp(symptoms.redness / 10)`, `sPain = clamp(symptoms.pain / 10)`, `sSwell = clamp(symptoms.swelling / 10)`.
       - `sChronic` mapped from `duration`: `'acute_days' -> 0.15`, `'weeks' -> 0.55`, `'chronic_months' -> 0.95` (and `sAcute = 1 - sChronic`).
    2. Compute per-condition **Visual Score (`0..1`)** and **Symptom Score (`0..1`)** across all 7 `ConditionId` classes:
       - `eczema`: visual = high `erythemaIndex` + `textureRoughness` + `scalingScore` + `globalDispersion` (patchy spread); symptom = high `sItch` + moderate `sRed` + `weeks/chronic` + low `sPain`.
       - `psoriasis`: visual = high `scalingScore` + `plaqueSharpness` + `erythemaIndex` + `sobelEdgeDensity`; symptom = moderate `sItch` + `sRed` + strong `sChronic` (`chronic_months`).
       - `acne`: visual = high `papulePustuleScore` + `focalConcentration` + `erythemaIndex` + low `scalingScore`; symptom = `sPain` + moderate `sSwell` + `sRed` + low `sItch`.
       - `tinea`: visual = high `annularRingScore` + `borderIrregularity` + moderate `scalingScore` + `erythemaIndex`; symptom = high `sItch` + `weeks` duration + low `sPain`.
       - `urticaria_contact`: visual = high `diffuseFlushScore` + `erythemaIndex` + `globalDispersion` + low `scalingScore` + low `melaninIndex`; symptom = high `sItch` + `sSwell` + `sRed` + strong `sAcute` (`acute_days`).
       - `pigmented_lesion`: visual = high `melaninIndex` + `colorVariegation` + `asymmetryScore` + `borderIrregularity` + `focalConcentration` + low `erythemaIndex`; symptom = low `sItch`/`sPain`/`sSwell` + `chronic_months`.
       - `healthy`: visual = low `lesionCoverageRatio` + low `erythemaIndex` + low `colorVariegation` + low `scalingScore` + low `papulePustuleScore`; symptom = low all 4 numeric symptoms (`1 - max(sItch, sRed, sPain, sSwell)`).
    3. Fuse visual and symptom branches:
       - Weight visual branch at `0.62 * qualityReliability + 0.25 * (1 - qualityReliability)` and symptom branch at `0.38` (damping visual influence when `quality.passed === false` or `qualityScore < 0.5`, while ensuring low image quality also reduces overall confidence!).
       - Apply temperature-scaled softmax (`temperature = 0.24` or calibrated scaling so clear prototypes win cleanly at `0.55..0.88` while ambiguous phenotypes retain meaningful secondary probabilities) to produce `probabilities: ConditionProbability[]` sorted descending and normalized to sum to `1.0`.
    4. Compute `UncertaintyReport`:
       - `normalizedEntropy = -sum(p * ln(max(p, 1e-12))) / Math.log(7)`.
       - `topMargin = probabilities[0].probability - probabilities[1].probability`.
       - `modalityAgreement`: cosine/rank agreement between visual-only class scores and symptom-only class scores (`0..1`).
       - `calibratedConfidence`: combine `probabilities[0].probability`, `quality.qualityScore`, `(1 - normalizedEntropy)`, and `topMargin` clamped in `[0.05, 0.98]`.
       - Set `isUncertain = true` and append clear explanatory strings to `reasons[]` whenever:
         - `!quality.passed` (include quality gate reason)
         - `normalizedEntropy > 0.74`
         - `topMargin < 0.10`
         - `calibratedConfidence < 0.50`
         - `modalityAgreement < 0.35` (explicitly flag visual-vs-symptom mismatch, e.g., severe pain/swelling with calm/healthy visual appearance).
    5. Build `contributions: FeatureContribution[]` listing the top 6–8 quantified drivers across `'visual_biomarker'`, `'cnn_local'`, `'vit_attention'`, and `'symptom'` categories with normalized positive weights and clear human-readable explanations.

    AVOID: Letting any single symptom force 100% probability without visual context or returning probabilities that fail `sum === 1.0`.
  </action>
  <verify>
    npm run typecheck; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; npx tsx -e "import { classifyMultimodal } from './server/engine/classifier'; const cell = (r,c)=>({row:r,col:c,weight:1/16,erythema:0.7,pigmentation:0.15,texture:0.65,lesionFraction:0.4,dominantSignal:'Texture & Scaling'}); const vf={biomarkers:{erythemaIndex:0.72,melaninIndex:0.12,colorVariegation:0.18,borderIrregularity:0.35,asymmetryScore:0.2,textureRoughness:0.7,scalingScore:0.85,lesionCoverageRatio:0.42},cnnLocal:{sobelEdgeDensity:0.55,microTextureEnergy:0.65,papulePustuleScore:0.1,annularRingScore:0.15,plaqueSharpness:0.86,diffuseFlushScore:0.25},vitAttention:{gridSize:4,cells:Array.from({length:16},(_,k)=>cell(Math.floor(k/4),k%4)),grid:Array.from({length:4},()=>[0.0625,0.0625,0.0625,0.0625]),focalConcentration:0.35,globalDispersion:0.8,maxPatchWeight:0.0625}}; const q={passed:true,qualityScore:0.9,sharpness:95,brightness:145,contrast:38,skinCoverage:0.85,warnings:[]}; const out=classifyMultimodal(vf,q,{itching:5,redness:7,pain:1,swelling:2,duration:'chronic_months'}); const sum=out.probabilities.reduce((a,p)=>a+p.probability,0); if (Math.abs(sum-1)>0.0001) throw new Error('Prob sum'); console.log('Top:', out.topCondition, 'Conf:', out.uncertainty.calibratedConfidence.toFixed(2), 'Uncertain:', out.uncertainty.isUncertain)"
  </verify>
  <done>
    `classifyMultimodal` produces normalized 7-class probability distributions, calibrated confidence, entropy/margin/quality/modality-conflict uncertainty flags, and structured feature contributions.
  </done>
</task>

<task type="auto">
  <name>Build personalized skin-care, nutrition, triage, and IEEE 2026 base-paper knowledge engine</name>
  <files>
    server/engine/recommendations.ts
  </files>
  <action>
    Create `server/engine/recommendations.ts` providing condition- and symptom-tailored skin-care routines, nutritional guidance, safety triage escalation, the 7-condition catalog, and the 2026 IEEE base-paper gap comparison.

    Steps:
    1. Export `CONDITION_CATALOG: ConditionInfo[]` covering all 7 `ConditionId` entries with clinical summary, typical visual biomarkers, and typical symptoms.
    2. Export `IEEE_2026_COMPARISON: IeeeBasePaperComparison` documenting Namasivayam et al., *"Skin Disease Detection using a Hybrid CNN and Vision Transformer Model"*, IEEE ICCMC 2026 (`DOI: 10.1109/ICCMC69250.2026.11625204`) with 5 concrete `gapsAddressed` rows:
       - Image-only input vs. Multimodal image + 5-symptom clinical fusion (`itching`, `redness`, `pain`, `swelling`, `duration`)
       - Black-box CNN+ViT softmax vs. Explainable dermatological biomarkers + `4×4` spatial patch attention heatmap + feature contribution breakdown
       - Uncalibrated overconfident predictions vs. Quality gate + normalized Shannon entropy + top-2 margin + modality-agreement uncertainty flagging
       - Label-only output vs. Symptom-adapted AM/PM skin-care, nutrition guidance, and urgency-tiered dermatologist triage
       - Academic model isolation vs. Prominent preliminary-screening disclaimer and accessible browser + API clinical workflow.
    3. Export `buildRecommendations(condition: ConditionId, symptoms: SymptomInput, visual: VisualFeatures, uncertainty: UncertaintyReport): { recommendations: CareRecommendations; triage: TriageGuidance }`:
       - Build rich condition-specific baseline guidance for each of the 7 conditions:
         - `amRoutine`, `pmRoutine`, `safeActives`, `ingredientsToAvoid` (for `tinea`, explicitly warn against unprescribed OTC hydrocortisone/topical steroids which can worsen fungal spread!), `nutritionFoods`, `micronutrients`, `hydrationGuidance`, `triggersToLimit`.
       - Dynamically populate `symptomAdaptations: string[]` and adjust routines based on symptom thresholds:
         - If `pain >= 6 || swelling >= 6 || redness >= 8`: prepend gentle barrier-only calming notice and instruct pausing exfoliating acids, retinoids, or benzoyl peroxide until acute tenderness subsides.
         - If `itching >= 7`: add cool-compress & friction/scratch protection guidance.
         - If `duration === 'chronic_months'`: recommend structured flare/diet/product diary for dermatologist consultation.
       - Compute `triage: TriageGuidance`:
         - `'prompt_evaluation'`: triggered when `condition === 'pigmented_lesion'` with elevated ABCDE indicators (`asymmetryScore >= 0.45 || borderIrregularity >= 0.45 || colorVariegation >= 0.45`), OR `pain >= 7`, OR `swelling >= 7`, OR (`uncertainty.isUncertain && (pain >= 5 || swelling >= 5 || redness >= 8)`).
         - `'recommended_visit'`: triggered when `uncertainty.isUncertain`, OR `duration === 'chronic_months'` for non-healthy conditions, OR `itching >= 7 || redness >= 7`.
         - `'routine'`: otherwise (including `healthy` with low symptoms and passed quality).
         - Always include actionable `redFlags[]` (rapid spreading erythema/warmth, purulent drainage, fever/chills, rapidly evolving/bleeding mole, facial/airway angioedema) and clear `recommendedAction`.

    AVOID: Prescriptive pharmaceutical dosages or definitive medical diagnostic phrasing.
  </action>
  <verify>
    npm run typecheck; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; npx tsx -e "import { buildRecommendations, CONDITION_CATALOG, IEEE_2026_COMPARISON } from './server/engine/recommendations'; const res = buildRecommendations('tinea', { itching: 8, redness: 7, pain: 2, swelling: 1, duration: 'weeks' }, { biomarkers: { erythemaIndex: 0.6, melaninIndex: 0.2, colorVariegation: 0.2, borderIrregularity: 0.5, asymmetryScore: 0.2, textureRoughness: 0.4, scalingScore: 0.4, lesionCoverageRatio: 0.25 }, cnnLocal: { sobelEdgeDensity: 0.5, microTextureEnergy: 0.4, papulePustuleScore: 0.1, annularRingScore: 0.8, plaqueSharpness: 0.4, diffuseFlushScore: 0.2 }, vitAttention: { gridSize: 4, cells: [], grid: [[0]], focalConcentration: 0.5, globalDispersion: 0.5, maxPatchWeight: 0.15 } }, { isUncertain: false, calibratedConfidence: 0.76, normalizedEntropy: 0.45, topMargin: 0.3, modalityAgreement: 0.85, reasons: [] }); console.log('Catalog:', CONDITION_CATALOG.length, 'Gaps:', IEEE_2026_COMPARISON.gapsAddressed.length, 'Urgency:', res.triage.urgency, 'Adaptations:', res.recommendations.symptomAdaptations.length)"
  </verify>
  <done>
    `CONDITION_CATALOG` has all 7 conditions, `IEEE_2026_COMPARISON` has 5 documented gaps with DOI, and `buildRecommendations` adapts skin-care, nutrition, and triage urgency to both condition and symptom severity.
  </done>
</task>

<task type="auto">
  <name>Wire runScreeningPipeline orchestrator and build end-to-end multimodal screening unit tests</name>
  <files>
    server/engine/screenPipeline.ts
    server/engine/__tests__/screeningEngine.test.ts
  </files>
  <action>
    Wire the end-to-end multimodal screening orchestrator and empirically test the complete pipeline from PNG/JPEG image buffers + symptoms to validated `ScreeningResult`.

    Steps:
    1. Create `server/engine/screenPipeline.ts` exporting `runScreeningPipeline(imageBuffer: Buffer, rawSymptoms: unknown): ScreeningResult`:
       - Parse & validate `rawSymptoms` with `SymptomInputSchema.parse(rawSymptoms)` (propagates clear `ZodError` on invalid symptom ranges/enums).
       - Run `decodeImageBuffer(imageBuffer)` -> `preprocessTo224(decoded)` -> `assessImageQuality(preprocessed)` -> `extractVisualFeatures(preprocessed)` -> `classifyMultimodal(visualFeatures, quality, symptoms)` -> `buildRecommendations(classification.topCondition, symptoms, visualFeatures, classification.uncertainty)`.
       - Construct `ScreeningResult` attaching `conditionLabel: CONDITION_LABELS[classification.topCondition]`, `preprocessedPreviewBase64: preprocessed.pngBase64`, `processedDimensions: { width: 224, height: 224 }`, `disclaimer: MEDICAL_DISCLAIMER`, and `ieeeComparison: IEEE_2026_COMPARISON`.
       - Validate final object with `ScreeningResultSchema.parse(result)` before returning so runtime invariant guarantees hold unconditionally.
    2. Create `server/engine/__tests__/screeningEngine.test.ts` testing:
       - **End-to-End Condition Screening (PNG & JPEG)**: run `runScreeningPipeline` across deterministic synthetic skin-lesion buffers + representative symptom profiles for all 7 screening categories (`eczema`, `psoriasis`, `acne`, `tinea`, `urticaria_contact`, `pigmented_lesion`, `healthy`), asserting valid `ScreeningResultSchema`, top-2 or top-1 clinical alignment, probability sum = `1.0`, and `processedDimensions` = `224×224`.
       - **Multimodal Symptom Fusion Effect**: take the same borderline erythematous lesion image and vary symptoms between acute itching + swelling (`acute_days`) vs chronic scaling (`chronic_months`), proving symptom fusion shifts `urticaria_contact` vs `psoriasis`/`eczema` probabilities and updates `contributions`.
       - **Uncertainty & Quality Flagging**: verify blurred/dark images and conflicting visual-vs-symptom inputs trigger `uncertainty.isUncertain === true` with populated `uncertainty.reasons` and lower `calibratedConfidence`.
       - **Personalized Care, Nutrition & Triage Escalation**: verify `pain: 8, swelling: 7` escalates triage to `'prompt_evaluation'` and adds acute barrier-only adaptations, `pigmented_lesion` with high ABCDE biomarkers triggers `'prompt_evaluation'`, `tinea` warns against topical steroids, and every result includes `MEDICAL_DISCLAIMER` and `IEEE_2026_COMPARISON`.
       - **Input Validation**: verify invalid symptom value (`itching: 15`) rejects with Zod error and corrupt buffer rejects with `ImageDecodeError`.

    AVOID: Mocking CV functions or `classifyMultimodal` inside `screeningEngine.test.ts`; run the real end-to-end buffer pipeline.
  </action>
  <verify>
    npm run typecheck; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; npx vitest run
  </verify>
  <done>
    `tsc --noEmit` exits 0 and `npx vitest run` executes and passes 100% of unit tests across both `visionPipeline.test.ts` and `screeningEngine.test.ts`.
  </done>
</task>

## Must-Haves
After all tasks complete, verify:
- [ ] `classifyMultimodal` scores all 7 conditions using visual + 5-symptom fusion with normalized probabilities summing to 1.0
- [ ] `uncertainty` explicitly flags low-quality, high-entropy, narrow-margin, and modality-conflict cases
- [ ] `buildRecommendations` delivers condition- and symptom-adapted AM/PM skin-care, nutrition, red flags, triage urgency, medical disclaimer, and 2026 IEEE gap comparison
- [ ] `runScreeningPipeline` validates inputs and outputs against `shared/schemas.ts` on real synthetic PNG and JPEG buffers
- [ ] Full `npx vitest run` suite passes 100%

## Success Criteria
- [ ] All tasks verified passing
- [ ] Must-haves confirmed
- [ ] Zero regressions in `visionPipeline.test.ts` or `typecheck`
