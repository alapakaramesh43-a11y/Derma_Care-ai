---
phase: 1
plan: 01
wave: 1
depends_on: []
files_modified:
  - package.json
  - tsconfig.json
  - vitest.config.ts
  - server/types/jpeg-js.d.ts
  - vite.config.ts
  - tailwind.config.ts
  - postcss.config.js
  - client/index.html
  - client/src/index.css
  - client/src/main.tsx
  - client/src/App.tsx
  - shared/types.ts
  - shared/schemas.ts
autonomous: true
gap_closure: false

must_haves:
  truths:
    - "TypeScript workspace compiles cleanly with zero errors across shared, server, and client"
    - "Pure-JS image decoders pngjs and jpeg-js import cleanly under Node v24 ESM without native compilation"
    - "Client Vite + React + Tailwind starter builds to dist/client cleanly"
    - "Shared domain types and Zod schemas enforce 7 skin screening classes, 5 symptom inputs, 4x4 ViT patch grid, uncertainty metrics, care/nutrition/triage outputs, and medical disclaimer"
  artifacts:
    - "package.json"
    - "tsconfig.json"
    - "vitest.config.ts"
    - "vite.config.ts"
    - "shared/types.ts"
    - "shared/schemas.ts"
    - "client/src/App.tsx"
  key_links:
    - "tsconfig.json and vitest.config.ts map @shared/* to shared/* and @client/* to client/src/*"
    - "vite.config.ts mounts client/ root and postcss.config.js loads Tailwind CSS + Autoprefixer"
    - "shared/schemas.ts validates runtime structures matching shared/types.ts"
---

# Plan 1.1: Workspace Foundation, Client/Server Scaffold & Shared Screening Contracts

## Objective
Initialize the Node.js v24 TypeScript full-stack workspace with pure-JS dependencies (`pngjs`, `jpeg-js`, `express`, `zod`, `react`, `vite`, `tailwindcss`, `vitest`), scaffold the `client/` Vite + React + Tailwind shell ready for Phase 3 UI wiring, and define the canonical `shared/` TypeScript contracts and Zod validation schemas used by the multimodal screening engine.

Purpose: Establish zero-native-dependency tooling and a single source of truth for multimodal screening types before implementing CV preprocessing and fusion logic.
Output: Configured npm workspace, working `typecheck`/`vite build`/`vitest` harness, `client/` starter app, and `shared/types.ts` + `shared/schemas.ts`.

## Context
Load these files for context:
- .gsd/SPEC.md
- .gsd/ROADMAP.md
- .gsd/REQUIREMENTS.md
- .gsd/DECISIONS.md

## Tasks

<task type="auto">
  <name>Initialize npm workspace, pure-JS dependencies, TypeScript, and Vitest configuration</name>
  <files>
    package.json
    tsconfig.json
    vitest.config.ts
    server/types/jpeg-js.d.ts
  </files>
  <action>
    Create the root Node.js ESM TypeScript project and install pinned dependencies compatible with Node v24.18.0 on Windows without native C++ toolchains.

    Steps:
    1. Write `package.json`:
       - `"name": "skincare-ai-screening"`, `"version": "1.0.0"`, `"private": true`, `"type": "module"`.
       - Scripts: `"dev:client": "vite"`, `"dev:server": "tsx watch server/index.ts"`, `"build": "vite build"`, `"typecheck": "tsc --noEmit"`, `"test": "vitest"`, `"test:run": "vitest run"`.
       - Dependencies: `"express": "^4.21.2"`, `"cors": "^2.8.5"`, `"multer": "^1.4.5-lts.1"`, `"pngjs": "^7.0.0"`, `"jpeg-js": "^0.4.4"`, `"zod": "^3.24.2"`, `"react": "^18.3.1"`, `"react-dom": "^18.3.1"`, `"lucide-react": "^0.475.0"`.
       - DevDependencies: `"typescript": "^5.7.3"`, `"tsx": "^4.19.3"`, `"vitest": "^3.0.7"`, `"vite": "^6.1.1"`, `"@vitejs/plugin-react": "^4.3.4"`, `"tailwindcss": "^3.4.17"`, `"postcss": "^8.5.3"`, `"autoprefixer": "^10.4.20"`, `"@types/node": "^22.13.4"`, `"@types/express": "^4.17.21"`, `"@types/cors": "^2.8.17"`, `"@types/multer": "^1.4.12"`, `"@types/pngjs": "^6.0.5"`, `"@types/react": "^18.3.18"`, `"@types/react-dom": "^18.3.16"`.
    2. Run `npm install` in the workspace root.
    3. Write `tsconfig.json` with `"target": "ES2022"`, `"lib": ["ES2022", "DOM", "DOM.Iterable"]`, `"module": "ESNext"`, `"moduleResolution": "bundler"`, `"jsx": "react-jsx"`, `"strict": true`, `"esModuleInterop": true`, `"skipLibCheck": true`, `"resolveJsonModule": true`, `"isolatedModules": true`, `"noEmit": true`, `"baseUrl": "."`, `"paths": { "@shared/*": ["shared/*"], "@client/*": ["client/src/*"] }`, `"include": ["client/src", "server", "shared", "vite.config.ts", "vitest.config.ts", "tailwind.config.ts"]`.
    4. Write `vitest.config.ts` using `defineConfig` from `'vitest/config'` with `resolve.alias` using `fileURLToPath(new URL('./shared', import.meta.url))` and `client/src`, `test: { environment: 'node', include: ['server/**/*.test.ts', 'shared/**/*.test.ts'] }`.
    5. Write `server/types/jpeg-js.d.ts` declaring module `'jpeg-js'` with `decode(jpegData: Buffer | Uint8Array, opts?: { useTArray?: boolean; colorTransform?: boolean; formatAsRGBA?: boolean; tolerantDecoding?: boolean; maxResolutionInMP?: number; maxMemoryUsageInMB?: number }): { width: number; height: number; data: Uint8Array; comments?: string[] }` and `encode(imgData: { data: Uint8Array | Buffer; width: number; height: number }, quality?: number): { data: Buffer; width: number; height: number }`, exported as `const jpeg` default export.

    AVOID: Installing `sharp`, `canvas`, `@tensorflow/tfjs-node`, or Tailwind v4 `@tailwindcss/oxide` because native Windows binary/compilation failures violate ADR-001.
    USE: Pure-JS `pngjs` + `jpeg-js` and Tailwind v3.4 + React 18.3 + Express 4.21 because they install cleanly on Windows Node 24.
  </action>
  <verify>
    npm run typecheck; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; node -e "import('pngjs').then(m => console.log('pngjs:', typeof m.PNG)); import('jpeg-js').then(m => console.log('jpeg:', typeof m.default.decode))"
  </verify>
  <done>
    `npm install` completes without native build errors, `tsc --noEmit` exits 0, and Node ESM reports `pngjs: function` and `jpeg: function`.
  </done>
</task>

<task type="auto">
  <name>Scaffold client Vite + React + Tailwind starter ready for Phase 3</name>
  <files>
    vite.config.ts
    tailwind.config.ts
    postcss.config.js
    client/index.html
    client/src/index.css
    client/src/main.tsx
    client/src/App.tsx
  </files>
  <action>
    Create the minimal Vite + React + Tailwind v3 starter under `client/` so production builds and alias resolution are verified early without implementing full Phase 3 UI controls yet.

    Steps:
    1. Write `tailwind.config.ts` exporting `Config` with `content: ['./client/index.html', './client/src/**/*.{ts,tsx}']`, `theme: { extend: { colors: { clinical: { 50: '#f0fdfa', 600: '#0d9488', 700: '#0f766e', 900: '#134e4a' } } } }`, `plugins: []`.
    2. Write ESM `postcss.config.js` exporting `export default { plugins: { tailwindcss: {}, autoprefixer: {} } };` (valid ESM under `"type": "module"` and avoids `PostCSS.AcceptedPlugin` TypeScript mismatch in `vite.config.ts`).
    3. Write `vite.config.ts` using `fileURLToPath(new URL(..., import.meta.url))` (never `__dirname` in ESM):
       - `root: fileURLToPath(new URL('./client', import.meta.url))`
       - `plugins: [react()]`
       - `resolve.alias`: `@shared` -> `./shared`, `@client` -> `./client/src`
       - `build: { outDir: '../dist/client', emptyOutDir: true }`
       - `server: { port: 5173, proxy: { '/api': 'http://localhost:3001' } }`.
    4. Write `client/index.html` with UTF-8 meta, viewport meta, title `"AI-Based Skin Disease Screening & Care Platform"`, and `<div id="root"></div>` + `<script type="module" src="/src/main.tsx"></script>`.
    5. Write `client/src/index.css` with `@tailwind base;`, `@tailwind components;`, `@tailwind utilities;`.
    6. Write `client/src/main.tsx` mounting `<App />` inside `React.StrictMode`.
    7. Write `client/src/App.tsx` rendering a clean clinical starter page showing the platform title, Velammal Institute of Technology academic subtitle, and a prominent preliminary-screening medical disclaimer notice.

    AVOID: Using `module.exports` in `postcss.config.js` (fails under `"type": "module"`).
    AVOID: Implementing full upload/webcam/results UI here (that belongs to Phase 3).
  </action>
  <verify>
    npm run typecheck; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; npm run build
  </verify>
  <done>
    `tsc --noEmit` exits 0 and `vite build` generates `dist/client/index.html` and compiled CSS/JS bundles without warnings or errors.
  </done>
</task>

<task type="auto">
  <name>Define shared multimodal screening types, clinical constants, and Zod validation schemas</name>
  <files>
    shared/types.ts
    shared/schemas.ts
  </files>
  <action>
    Define the single source of truth for all multimodal screening contracts, 7 skin conditions, 5-symptom clinical input, CV biomarkers, CNN-local + ViT 4x4 patch attention structures, uncertainty calibration, care/nutrition/triage outputs, and IEEE 2026 comparison metadata.

    Steps:
    1. Create `shared/types.ts` exporting:
       - `ConditionId = 'eczema' | 'psoriasis' | 'acne' | 'tinea' | 'urticaria_contact' | 'pigmented_lesion' | 'healthy'`
       - `SymptomDuration = 'acute_days' | 'weeks' | 'chronic_months'`
       - `SymptomInput` (`itching`, `redness`, `pain`, `swelling`: 0-10 numbers; `duration: SymptomDuration`)
       - `ImageQualityReport` (`passed`, `qualityScore`, `sharpness`, `brightness`, `contrast`, `skinCoverage`, `warnings: string[]`)
       - `DermatologicalBiomarkers` (`erythemaIndex`, `melaninIndex`, `colorVariegation`, `borderIrregularity`, `asymmetryScore`, `textureRoughness`, `scalingScore`, `lesionCoverageRatio`)
       - `CnnLocalFeatures` (`sobelEdgeDensity`, `microTextureEnergy`, `papulePustuleScore`, `annularRingScore`, `plaqueSharpness`, `diffuseFlushScore`)
       - `PatchAttentionCell` (`row`, `col`, `weight`, `erythema`, `pigmentation`, `texture`, `lesionFraction`, `dominantSignal`)
       - `VitPatchAttention` (`gridSize: 4`, `cells: PatchAttentionCell[]`, `grid: number[][]`, `focalConcentration`, `globalDispersion`, `maxPatchWeight`)
       - `VisualFeatures` (`biomarkers: DermatologicalBiomarkers`, `cnnLocal: CnnLocalFeatures`, `vitAttention: VitPatchAttention`)
       - `ConditionProbability` (`conditionId`, `label`, `probability`, `visualScore`, `symptomScore`, `fusedLogit`)
       - `FeatureContribution` (`feature`, `category: 'visual_biomarker' | 'cnn_local' | 'vit_attention' | 'symptom'`, `weight`, `explanation`)
       - `UncertaintyReport` (`isUncertain`, `calibratedConfidence`, `normalizedEntropy`, `topMargin`, `modalityAgreement`, `reasons: string[]`)
       - `TriageUrgency = 'routine' | 'recommended_visit' | 'prompt_evaluation'`
       - `CareRecommendations` (`amRoutine`, `pmRoutine`, `safeActives`, `ingredientsToAvoid`, `nutritionFoods`, `micronutrients`, `hydrationGuidance`, `triggersToLimit`, `symptomAdaptations`)
       - `TriageGuidance` (`urgency`, `headline`, `rationale`, `redFlags`, `recommendedAction`)
       - `IeeeGapRow` (`aspect`, `basePaperLimitation`, `platformExtension`)
       - `IeeeBasePaperComparison` (`basePaperTitle`, `basePaperAuthors`, `venue`, `doi`, `gapsAddressed: IeeeGapRow[]`)
       - `ConditionInfo` (`id: ConditionId`, `label`, `summary`, `typicalBiomarkers: string[]`, `typicalSymptoms: string[]`)
       - `ScreeningResult` (`condition: ConditionId`, `conditionLabel: string`, `probabilities: ConditionProbability[]`, `quality: ImageQualityReport`, `visualFeatures: VisualFeatures`, `symptoms: SymptomInput`, `uncertainty: UncertaintyReport`, `contributions: FeatureContribution[]`, `recommendations: CareRecommendations`, `triage: TriageGuidance`, `disclaimer: string`, `ieeeComparison: IeeeBasePaperComparison`, `preprocessedPreviewBase64?: string`, `processedDimensions: { width: 224; height: 224 }`)
    2. Create `shared/schemas.ts` exporting:
       - `CONDITION_IDS` tuple and `CONDITION_LABELS: Record<ConditionId, string>`
       - `MEDICAL_DISCLAIMER` constant clearly stating preliminary AI educational screening is not a clinical diagnosis, biopsy replacement, or prescription tool and advising certified dermatologist evaluation
       - `ConditionIdSchema`, `SymptomDurationSchema`, `SymptomInputSchema` (enforcing `0 <= val <= 10` for `itching`, `redness`, `pain`, `swelling`), `PatchAttentionCellSchema`, `VitPatchAttentionSchema` (refining `cells.length === 16`, `grid.length === 4`, every row length 4), `ScreeningResultSchema` (validating complete payload, including non-empty `disclaimer`).

    AVOID: Duplicating condition names or symptom interfaces separately in `server/` or `client/`.
    USE: Strict shared contracts in `shared/types.ts` and `shared/schemas.ts`.
  </action>
  <verify>
    npm run typecheck; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; npx tsx -e "import { SymptomInputSchema, CONDITION_IDS, MEDICAL_DISCLAIMER } from './shared/schemas'; const ok = SymptomInputSchema.parse({ itching: 5, redness: 6, pain: 1, swelling: 2, duration: 'weeks' }); const bad = SymptomInputSchema.safeParse({ itching: 11, redness: 0, pain: 0, swelling: 0, duration: 'weeks' }); if (bad.success) throw new Error('Should fail'); if (CONDITION_IDS.length !== 7) throw new Error('Count'); if (MEDICAL_DISCLAIMER.length < 30) throw new Error('Disclaimer'); console.log('Contracts verified:', ok.duration, CONDITION_IDS.length)"
  </verify>
  <done>
    `tsc --noEmit` exits 0, `CONDITION_IDS` contains all 7 classes, `SymptomInputSchema` accepts valid symptoms and rejects out-of-range inputs (`itching: 11`), and `MEDICAL_DISCLAIMER` is exported.
  </done>
</task>

## Must-Haves
After all tasks complete, verify:
- [ ] `npm run typecheck` exits 0 across `shared/`, `server/`, and `client/`
- [ ] `npm run build` produces `dist/client/index.html` cleanly
- [ ] `pngjs` and `jpeg-js` import cleanly in Node v24 ESM without native bindings
- [ ] `shared/types.ts` and `shared/schemas.ts` validate `SymptomInput`, 7 `ConditionId` values, 4×4 patch grid invariants, and `ScreeningResult`

## Success Criteria
- [ ] All tasks verified passing
- [ ] Must-haves confirmed
- [ ] Zero native compilation errors on Windows
