---
phase: 3
plan: 02
wave: 2
depends_on:
  - "01"
files_modified:
  - client/src/lib/visualHelpers.ts
  - client/src/components/UncertaintyQualityBanner.tsx
  - client/src/components/AttentionHeatmapViewer.tsx
  - client/src/components/ExplainabilityBreakdown.tsx
  - client/src/components/CareNutritionPanel.tsx
  - client/src/components/TriageGuidanceCard.tsx
  - client/src/components/IeeeComparisonCatalog.tsx
  - client/src/App.tsx
  - client/src/index.css
  - client/src/lib/__tests__/visualHelpers.test.ts
autonomous: true
gap_closure: false

must_haves:
  truths:
    - "Uncertainty & Quality Alert Banner surfaces quality.warnings, uncertainty.reasons, calibratedConfidence, normalizedEntropy, topMargin, and modalityAgreement clearly"
    - "Interactive 224x224 Preprocessed Skin Image renders with a toggleable 4x4 ViT Patch Attention Heatmap Overlay (opacity slider + hover/click cell inspector showing weight, metrics, and dominantSignal)"
    - "Differential Probability Breakdown renders all 7 conditions with calibrated probability, visualScore vs symptomScore comparison, 8 visual biomarkers, 6 CNN local features, and multimodal feature contribution bars"
    - "Personalized Skin-Care Routine (AM/PM, safe actives, ingredients to avoid, symptom adaptations), Nutrition Guidance (foods, micronutrients, hydration, triggers), and Professional Consultation Triage (urgency tier, red flags, Print Report, Export JSON) are displayed cleanly"
    - "2026 IEEE Base Paper Comparison (Namasivayam et al., ICCMC 2026, DOI: 10.1109/ICCMC69250.2026.11625204, 5-gap resolution table) and 7-Condition Catalog render cleanly alongside responsive Tailwind and @media print rules"
  artifacts:
    - "client/src/lib/visualHelpers.ts"
    - "client/src/components/UncertaintyQualityBanner.tsx"
    - "client/src/components/AttentionHeatmapViewer.tsx"
    - "client/src/components/ExplainabilityBreakdown.tsx"
    - "client/src/components/CareNutritionPanel.tsx"
    - "client/src/components/TriageGuidanceCard.tsx"
    - "client/src/components/IeeeComparisonCatalog.tsx"
    - "client/src/App.tsx"
    - "client/src/index.css"
    - "client/src/lib/__tests__/visualHelpers.test.ts"
  key_links:
    - "AttentionHeatmapViewer normalizes cell.weight via visualHelpers.ts relative to maxPatchWeight so 4x4 ViT softmax weights render with clear visual contrast"
    - "TriageGuidanceCard triggers window.print() matching @media print rules in client/src/index.css and downloads structured JSON built by buildScreeningReportJson"
    - "App.tsx mounts all Results Workspace components in Screening Workspace and IeeeComparisonCatalog in the research comparison tab"
---

# Plan 3.2: Screening Results, Explainability Heatmap, Care/Triage & IEEE 2026 Workspace

## Objective
Build the complete Screening Results & Explainability Workspace on top of Plan 3.1's intake foundation: `UncertaintyQualityBanner`, interactive 224×224 `AttentionHeatmapViewer` (4×4 ViT patch grid with opacity control and hover/click cell inspector), `ExplainabilityBreakdown` (7-class differential visual vs symptom scores, biomarkers, CNN local features, and multimodal feature contributions), `CareNutritionPanel`, `TriageGuidanceCard` (with Print Report and Export JSON), `IeeeComparisonCatalog` (2026 IEEE ICCMC 5-gap table + 7-condition catalog), responsive Tailwind & `@media print` styling, and unit tests for visual/export helpers.

Purpose: Deliver every user-facing visualization, medical safety safeguard, personalized care/nutrition guidance card, and academic IEEE 2026 gap comparison required by SPEC Goals 1–4 and REQ-01/04/05/06.
Output: Six focused React visualization/care components, `client/src/lib/visualHelpers.ts`, updated `client/src/App.tsx` and `client/src/index.css`, and `client/src/lib/__tests__/visualHelpers.test.ts`.

## Context
Load these files for context:
- .gsd/SPEC.md
- .gsd/ROADMAP.md
- .gsd/REQUIREMENTS.md
- shared/types.ts
- shared/schemas.ts
- server/engine/visualFeatures.ts
- server/engine/classifier.ts
- server/engine/recommendations.ts
- client/src/lib/api.ts
- client/src/App.tsx
- client/src/index.css

## Tasks

<task type="auto">
  <name>Build visual helpers, UncertaintyQualityBanner, interactive 4x4 AttentionHeatmapViewer, and ExplainabilityBreakdown</name>
  <files>
    client/src/lib/visualHelpers.ts
    client/src/components/UncertaintyQualityBanner.tsx
    client/src/components/AttentionHeatmapViewer.tsx
    client/src/components/ExplainabilityBreakdown.tsx
  </files>
  <action>
    Create the pure presentation/normalization helpers and the explainability + attention visualization components consuming `ScreeningResult`.

    Steps:
    1. In `client/src/lib/visualHelpers.ts`:
       - Export `normalizeAttentionCellIntensity(weight: number, maxPatchWeight: number, minPatchWeight = 0): number`: because `VitPatchAttention.cells` are softmax-normalized across 16 patches (typically `~0.04` to `~0.25`), map `weight` linearly relative to `[minPatchWeight, maxPatchWeight]` (clamped `[0, 1]`, falling back to `weight / Math.max(0.01, maxPatchWeight)` when spread < `0.005`) so focal regions always contrast visibly.
       - Export `getAttentionOverlayRgba(intensity: number, opacity: number): string`: interpolate `[0..1]` intensity along a readable clinical thermal ramp (cool sky/teal at low -> amber at mid -> coral/crimson at peak) scaled cleanly by clamped `opacity` `[0..1]`.
       - Export `formatPercent(value: number, decimals = 0): string`: safely formats `[0..1]` values (`Math.max(0, Math.min(1, value)) * 100`).
       - Export `BIOMARKER_META` (8 keys matching `DermatologicalBiomarkers`) and `CNN_LOCAL_META` (6 keys matching `CnnLocalFeatures`) descriptor arrays so biomarker cards render uniformly without repetitive JSX.
       - Export `CONTRIBUTION_CATEGORY_META` (`visual_biomarker`, `cnn_local`, `vit_attention`, `symptom` badge labels & Tailwind classes) and `TRIAGE_META: Record<TriageUrgency, ...>` (`routine`, `recommended_visit`, `prompt_evaluation` labels, icon tone, and Tailwind badge/border classes).
       - Export `buildScreeningReportJson(result: ScreeningResult, exportedAt?: string)` returning `{ reportVersion: '1.0', exportedAt: exportedAt ?? new Date().toISOString(), institution: 'Velammal Institute of Technology - Dept. of CSE (2026-2027)', ieeeReference: result.ieeeComparison.doi, disclaimer: result.disclaimer, screening: result }` and `formatReportFilename(condition: ConditionId, date?: Date): string` (`skin-screening-${condition}-${YYYYMMDD-HHmmss}.json`).
    2. In `client/src/components/UncertaintyQualityBanner.tsx`:
       - Accept `{ quality: ImageQualityReport; uncertainty: UncertaintyReport }`.
       - Render the Uncertainty Alert panel: high-contrast amber/rose banner when `uncertainty.isUncertain` is true ("Uncertain / Low-Confidence Screening — Clinician Review Advised") or calm teal confirmation badge when false; list every item in `uncertainty.reasons`; display the 4 calibrated telemetry tiles (`Calibrated Confidence`, `Normalized Entropy`, `Top-2 Margin`, `Modality Agreement`).
       - Render the 224×224 Image Quality Gate panel: `quality.passed` status pill, `qualityScore` %, 4 metric pills (`Sharpness`, `Brightness`, `Contrast`, `Skin Coverage`), and bullet list of `quality.warnings` whenever present.
    3. In `client/src/components/AttentionHeatmapViewer.tsx`:
       - Accept `{ preprocessedPreviewBase64?: string; vitAttention: VitPatchAttention; conditionLabel: string }`.
       - Sort a copy of `vitAttention.cells` by `row * 4 + col` so all 16 grid cells align deterministically with the 4×4 overlay over the 224×224 `preprocessedPreviewBase64` `<img />` (`aspect-square`, `w-full max-w-[300px]`, fallback clean neutral grid placeholder if `preprocessedPreviewBase64` is absent).
       - Provide controls for toggling the heatmap overlay On/Off (`showHeatmap`) and adjusting overlay opacity (`0%`–`85%`, default `55%`).
       - Track `selectedCoord` (`{ row, col }`), initializing/resetting via `useEffect` whenever `vitAttention` changes to the cell with the highest `weight`.
       - Make each of the 16 overlay cells an interactive `<button type="button">` supporting hover (`onMouseEnter`), keyboard focus (`onFocus`), and click (`onClick`) to update `selectedCoord`. Compute `minWeight` and `maxPatchWeight`, apply `getAttentionOverlayRgba(normalizeAttentionCellIntensity(...), effectiveOpacity)` when `showHeatmap` is enabled, and draw a crisp ring around the active cell.
       - Render an adjacent Cell Inspector panel showing `Patch (Row {row + 1}, Col {col + 1})`, `Attention Weight`, `Dominant Signal`, 4 metric bars (`Erythema`, `Pigmentation`, `Texture`, `Lesion Fraction`), plus global `Focal Concentration` and `Global Dispersion` readouts and a color intensity legend.
    4. In `client/src/components/ExplainabilityBreakdown.tsx`:
       - Accept `{ result: ScreeningResult; conditionCatalog?: ConditionInfo[] }`.
       - Render top-predicted condition header (`result.conditionLabel`, calibrated confidence badge, and matched `ConditionInfo.summary` if available).
       - Render the **7-Condition Differential Probability Breakdown**: iterate over `result.probabilities`, showing rank, label, calibrated `probability` bar + percentage, paired `Visual Score` vs `Symptom Score` dual mini-bars (`0–100%`), and `fusedLogit` value.
       - Render **Multimodal Feature Contributions** (`result.contributions`) with category badge, proportional bar (`formatPercent(c.weight, 1)`), and `c.explanation`.
       - Render **Dermatological Biomarkers & CNN Local Descriptors** using `BIOMARKER_META` and `CNN_LOCAL_META` grids (`0–100%` horizontal meters, highlighting ABCDE features clearly).

    AVOID: Using raw `cell.weight` directly as CSS alpha without normalizing against `maxPatchWeight` — `vitAttention.cells` sum to 1.0 across 16 patches so unnormalized values (~0.06–0.22) look faint and indistinguishable.
    USE: `useEffect` reset on `vitAttention` reference change so the Cell Inspector always highlights the peak patch of the latest screening run.
  </action>
  <verify>
    npm run typecheck
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    foreach ($f in @('client/src/lib/visualHelpers.ts', 'client/src/components/UncertaintyQualityBanner.tsx', 'client/src/components/AttentionHeatmapViewer.tsx', 'client/src/components/ExplainabilityBreakdown.tsx')) { if (-not (Test-Path $f)) { throw "Missing expected file: $f" } }
  </verify>
  <done>
    All 4 explainability/heatmap files compile cleanly under `tsc --noEmit` with zero errors and normalize 4×4 patch attention cleanly over the 224×224 preprocessed preview.
  </done>
</task>

<task type="auto">
  <name>Build CareNutritionPanel, TriageGuidanceCard with Print/JSON export, and IeeeComparisonCatalog components</name>
  <files>
    client/src/components/CareNutritionPanel.tsx
    client/src/components/TriageGuidanceCard.tsx
    client/src/components/IeeeComparisonCatalog.tsx
  </files>
  <action>
    Implement the personalized skin-care & nutrition guidance panel, professional consultation triage card (with Print Report and Export JSON actions), and the 2026 IEEE base-paper gap-resolution + 7-condition catalog view.

    Steps:
    1. In `client/src/components/CareNutritionPanel.tsx`:
       - Accept `{ recommendations: CareRecommendations; conditionLabel: string }`.
       - Render clean two-card responsive grid (`xl:grid-cols-2`):
         - **Personalized Skin-Care Routine**: highlight `symptomAdaptations` callouts at top; list numbered `amRoutine` and `pmRoutine` steps; display `safeActives` pills; display `ingredientsToAvoid` warning list.
         - **Evidence-Informed Nutrition Guidance**: list `nutritionFoods` anti-inflammatory recommendations; render `micronutrients` badge pills; display `hydrationGuidance` callout; list `triggersToLimit` items to moderate.
    2. In `client/src/components/TriageGuidanceCard.tsx`:
       - Accept `{ result: ScreeningResult }`.
       - Use `TRIAGE_META[result.triage.urgency]` to render the urgency tier badge (`routine`, `recommended_visit`, `prompt_evaluation`), `triage.headline`, `triage.rationale`, `triage.recommendedAction`, and the emergency `triage.redFlags` checklist.
       - Include two action buttons (`className="print:hidden"`):
         - **Print Report**: calls `window.print()`.
         - **Export JSON**: serializes `buildScreeningReportJson(result)` with `JSON.stringify(..., null, 2)` into a `Blob` (`type: 'application/json'`), triggers a download named via `formatReportFilename(result.condition)`, and immediately revokes the temporary object URL.
    3. In `client/src/components/IeeeComparisonCatalog.tsx`:
       - Accept `{ ieeeComparison: IeeeBasePaperComparison; conditions: ConditionInfo[]; activeConditionId?: ConditionId; loading?: boolean; error?: string | null; onRetry?: () => void }`.
       - Render the IEEE base-paper citation card clearly displaying:
         - Title: `ieeeComparison.basePaperTitle` (*"Skin Disease Detection using a Hybrid CNN and Vision Transformer Model"*)
         - Authors & Venue: `Namasivayam et al.` · `IEEE International Conference on Computing Methodologies and Communication (ICCMC 2026)`
         - DOI: `10.1109/ICCMC69250.2026.11625204`
       - Render the responsive **5-Gap Resolution Table** (`Aspect` | `2026 IEEE Base Paper Limitation` | `Our Platform Extension`) mapping over `ieeeComparison.gapsAddressed`.
       - Render the **7-Condition Screening Catalog** (`conditions`), highlighting the card matching `activeConditionId` with an `"Active Screen"` pill, and showing each condition's `summary`, `typicalBiomarkers`, and `typicalSymptoms` (plus loading/error retry handling when `conditions` haven't loaded yet).

    AVOID: Duplicating the IEEE comparison copy hardcoded inside JSX when `ieeeComparison` from `ConditionsResponse` / `ScreeningResult` already provides the authoritative `Namasivayam et al., ICCMC 2026, DOI: 10.1109/ICCMC69250.2026.11625204` dataset.
    USE: `print:hidden` on interactive Print/Export action buttons so printed clinical summaries look clean and report-ready.
  </action>
  <verify>
    npm run typecheck
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    foreach ($f in @('client/src/components/CareNutritionPanel.tsx', 'client/src/components/TriageGuidanceCard.tsx', 'client/src/components/IeeeComparisonCatalog.tsx')) { if (-not (Test-Path $f)) { throw "Missing expected file: $f" } }
  </verify>
  <done>
    `CareNutritionPanel.tsx`, `TriageGuidanceCard.tsx`, and `IeeeComparisonCatalog.tsx` compile cleanly under strict TypeScript and support personalized care/nutrition, triage red flags, Print/JSON export, and the 5-gap IEEE 2026 table + 7-condition catalog.
  </done>
</task>

<task type="auto">
  <name>Wire complete Results & IEEE Workspace in App.tsx, add responsive/print CSS, and verify client helper unit tests</name>
  <files>
    client/src/App.tsx
    client/src/index.css
    client/src/lib/__tests__/visualHelpers.test.ts
  </files>
  <action>
    Integrate all Plan 3.2 components into `client/src/App.tsx`, add clean responsive & `@media print` stylesheet rules in `client/src/index.css`, and verify pure presentation/report helpers with Vitest unit tests.

    Steps:
    1. In `client/src/App.tsx`:
       - Replace the interim summary card in the right Results column (`Screening Workspace`) with the full interactive workspace when `screeningResult` is present:
         1. `<UncertaintyQualityBanner quality={screeningResult.quality} uncertainty={screeningResult.uncertainty} />`
         2. `<TriageGuidanceCard result={screeningResult} />`
         3. Responsive explainability grid combining `<AttentionHeatmapViewer />` and `<ExplainabilityBreakdown result={screeningResult} conditionCatalog={conditionsData?.conditions} />`
         4. `<CareNutritionPanel recommendations={screeningResult.recommendations} conditionLabel={screeningResult.conditionLabel} />`
         5. Compact academic traceability footer citing `screeningResult.ieeeComparison` with a `"View Full IEEE 2026 Gap Table & 7-Condition Catalog"` button (`print:hidden`) that switches to the second tab.
       - Replace the interim `IEEE 2026 & Condition Catalog` tab content with `<IeeeComparisonCatalog />` wired to `conditionsData` (falling back to `screeningResult?.ieeeComparison` if needed), `screeningResult?.condition`, `conditionsLoading`, `conditionsError`, and `reloadConditions`.
       - Mark the left intake column (`lg:col-span-5`) `print:hidden` when `screeningResult` is available so printing focuses cleanly on the clinical header, medical disclaimer, and screening report while expanding the results column to full width (`print:col-span-12`).
    2. In `client/src/index.css`:
       - Keep `@tailwind base; @tailwind components; @tailwind utilities;`.
       - Add `@layer base` crisp typography/focus-ring polish and clean scrollbar styling.
       - Add `@media print` rules:
         - `@page { margin: 12mm; }`
         - Force crisp white background, dark slate text, and `print-color-adjust: exact; -webkit-print-color-adjust: exact;` on color badges, progress bars, and heatmap cells.
         - Add `.print-avoid-break { break-inside: avoid; page-break-inside: avoid; }` and apply where helpful in `App.tsx` / report cards.
    3. In `client/src/lib/__tests__/visualHelpers.test.ts`:
       - Write unit tests for `normalizeAttentionCellIntensity` (uniform cells, zero `maxPatchWeight`, min/max linear range), `getAttentionOverlayRgba` (valid `rgba(...)` output across intensities `0`, `0.5`, `1` and clamped opacity), `formatPercent`, `TRIAGE_META` (all 3 `TRIAGE_URGENCIES` covered), `formatReportFilename`, and `buildScreeningReportJson` (verifying `disclaimer`, `ieeeReference`, `exportedAt`, and `screening` payload without mutating input).

    AVOID: Printing raw `<input type="range">` intake sliders or webcam controls onto paper reports — ensure intake controls and tab buttons carry `print:hidden` while the header, Velammal attribution, medical disclaimer, and full screening report stay crisp in print preview.
    USE: Full empirical verification (`typecheck`, `vite build`, and `vitest run`) after final edits.
  </action>
  <verify>
    npm run typecheck
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    npm run build
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    npm test
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
  </verify>
  <done>
    `npm run typecheck` exits 0, `npm run build` outputs clean `dist/client` production assets, and `npm test` passes 100% of server, shared, and client unit tests (`api.test.ts` + `visualHelpers.test.ts` + Phase 1/2 suites).
  </done>
</task>

## Must-Haves
After all tasks complete, verify:
- [ ] Uncertainty & Quality Alert Banner surfaces `quality.warnings`, `uncertainty.reasons`, `calibratedConfidence`, `normalizedEntropy`, `topMargin`, and `modalityAgreement`
- [ ] Interactive 224×224 preprocessed preview + 4×4 ViT patch attention heatmap overlay supports show/hide toggle, opacity slider, and hover/click cell inspector showing cell metrics and `dominantSignal`
- [ ] Differential probability breakdown displays visual vs symptom scores across all 7 conditions alongside visual biomarkers, CNN local features, and multimodal feature contribution bars
- [ ] Skin-care routine (AM/PM, safe actives, avoid list, symptom adaptations), nutrition guidance, triage urgency + red flags, Print Report, and Export JSON actions all work cleanly
- [ ] 2026 IEEE Base Paper comparison (`Namasivayam et al., ICCMC 2026, DOI: 10.1109/ICCMC69250.2026.11625204`, 5-gap resolution table) and 7-condition catalog render with responsive Tailwind + `@media print` styling

## Success Criteria
- [ ] All 3 tasks verified passing
- [ ] Must-haves confirmed against Phase 3 roadmap goal and SPEC
- [ ] `npm run typecheck`, `npm run build`, and `npm test` pass with zero regressions
