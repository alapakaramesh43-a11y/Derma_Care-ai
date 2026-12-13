---
phase: 2
plan: 01
wave: 1
depends_on: []
files_modified:
  - shared/types.ts
  - shared/schemas.ts
  - server/fixtures/clinicalSamples.ts
  - server/app.ts
  - server/index.ts
autonomous: true
gap_closure: false

must_haves:
  truths:
    - "Shared contracts define ScreeningRequestSchema, ClinicalSampleSchema, and API response schemas without breaking Phase 1 exports"
    - "Deterministic synthetic generator produces 8 224x224 PNG clinical samples (all 7 skin conditions plus a low-quality blurry/dark sample) with default symptom presets"
    - "Express API exposes GET /api/health, GET /api/conditions, GET /api/samples, and POST /api/screen supporting both multipart/form-data and JSON base64 payloads"
    - "API enforces strict Zod validation and returns structured 400, 413, 415, and 404 JSON error responses without leaking stack traces"
    - "Production static serving serves built client assets (dist/client, fallback client/dist) without shadowing /api/* routes or breaking Vite dev proxy"
  artifacts:
    - "shared/types.ts"
    - "shared/schemas.ts"
    - "server/fixtures/clinicalSamples.ts"
    - "server/app.ts"
    - "server/index.ts"
  key_links:
    - "server/fixtures/clinicalSamples.ts generates deterministic PNG buffers aligned with Phase 1 visualFeatures/qualityGate thresholds"
    - "server/app.ts wires POST /api/screen to runScreeningPipeline, GET /api/conditions to CONDITION_CATALOG & IEEE_2026_COMPARISON, and GET /api/samples to CLINICAL_SAMPLES"
    - "server/index.ts boots createApp() on process.env.PORT || 3001 with --prod flag and graceful shutdown"
---

# Plan 2.1: Shared API Contracts, Synthetic Clinical Samples & Express Server

## Objective
Define the shared HTTP request/sample/response contracts in `shared/`, build a deterministic pure-JavaScript synthetic skin-lesion PNG fixture generator (`server/fixtures/clinicalSamples.ts`) covering all 7 dermatological screening categories plus a low-quality blurry/dark sample with default symptom presets, and implement the Express REST API (`server/app.ts`, `server/index.ts`) supporting both `multipart/form-data` uploads and JSON base64 payloads with strict validation, proper HTTP 400/413/415/404 handling, and production static asset serving.

Purpose: Expose the verified Phase 1 multimodal screening engine over a clean, documented HTTP contract that both Phase 2 integration tests and the Phase 3 React UI consume directly.
Output: Extended `shared/types.ts` + `shared/schemas.ts`, deterministic `server/fixtures/clinicalSamples.ts`, and runnable Express server (`server/app.ts`, `server/index.ts`).

## Context
Load these files for context:
- .gsd/SPEC.md
- .gsd/ROADMAP.md
- .gsd/REQUIREMENTS.md
- shared/types.ts
- shared/schemas.ts
- server/engine/screenPipeline.ts
- server/engine/imageDecoder.ts
- server/engine/recommendations.ts
- server/engine/qualityGate.ts
- server/engine/__tests__/screeningEngine.test.ts
- vite.config.ts

## Tasks

<task type="auto">
  <name>Extend shared contracts with API request, clinical sample, and endpoint response schemas</name>
  <files>
    shared/types.ts
    shared/schemas.ts
  </files>
  <action>
    Append API request, clinical sample preset, and HTTP endpoint response interfaces and Zod schemas to `shared/types.ts` and `shared/schemas.ts` while preserving all existing Phase 1 exports unmodified.

    Steps:
    1. In `shared/types.ts`, export:
       - `ScreeningRequest` (`imageBase64: string; symptoms: SymptomInput`)
       - `SampleQualityExpectation = 'clear' | 'low_quality'`
       - `ClinicalSample` (`id: string; title: string; description: string; expectedCondition: ConditionId | null; qualityExpectation: SampleQualityExpectation; suggestedSymptoms: SymptomInput; mimeType: 'image/png'; width: 224; height: 224; dataUrl: string`)
       - `HealthResponse` (`status: 'ok'; service: string; version: string; model: string; ieeeReference: string; conditionCount: number; timestamp: string`)
       - `ConditionsResponse` (`conditions: ConditionInfo[]; ieeeComparison: IeeeBasePaperComparison; disclaimer: string`)
       - `SamplesResponse` (`samples: ClinicalSample[]`)
       - `ApiErrorResponse` (`error: string; code: string; message: string; details?: unknown`)
    2. In `shared/schemas.ts`, import the new types from `./types` and export matching Zod schemas annotated with `z.ZodType<T>`:
       - `ScreeningRequestSchema`: `z.object({ imageBase64: z.string().trim().min(1, 'imageBase64 is required'), symptoms: SymptomInputSchema })`
       - `ClinicalSampleSchema`: validates `id`, `title`, `description`, `expectedCondition: ConditionIdSchema.nullable()`, `qualityExpectation: z.enum(['clear', 'low_quality'])`, `suggestedSymptoms: SymptomInputSchema`, `mimeType: z.literal('image/png')`, `width: z.literal(224)`, `height: z.literal(224)`, `dataUrl: z.string().startsWith('data:image/png;base64,')`
       - `HealthResponseSchema`, `ConditionsResponseSchema`, `SamplesResponseSchema`, `ApiErrorResponseSchema`

    AVOID: Altering or renaming any existing Phase 1 schema/type (`SymptomInputSchema`, `ScreeningResultSchema`, `CONDITION_IDS`, `MEDICAL_DISCLAIMER`) because Phase 1 unit tests depend on their exact names and shapes.
    USE: `z.ZodType<InterfaceName>` annotations matching the existing `shared/schemas.ts` convention so TypeScript verifies schema/interface parity at compile time.
  </action>
  <verify>
    npm run typecheck; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; npx tsx -e "import { ScreeningRequestSchema, ClinicalSampleSchema, HealthResponseSchema } from './shared/schemas'; const req = ScreeningRequestSchema.parse({ imageBase64: 'data:image/png;base64,AAAA', symptoms: { itching: 5, redness: 4, pain: 1, swelling: 0, duration: 'weeks' } }); const health = HealthResponseSchema.parse({ status: 'ok', service: 'skincare-ai-screening', version: '1.0.0', model: 'Hybrid-CNN-ViT-Multimodal-v1', ieeeReference: '10.1109/ICCMC69250.2026.11625204', conditionCount: 7, timestamp: new Date().toISOString() }); const bad = ScreeningRequestSchema.safeParse({ imageBase64: '', symptoms: { itching: 11 } }); if (bad.success) throw new Error('Expected failure'); console.log('Schemas OK:', req.symptoms.duration, health.conditionCount, typeof ClinicalSampleSchema)"
  </verify>
  <done>
    `npm run typecheck` exits 0 and `ScreeningRequestSchema` / `ClinicalSampleSchema` / response schemas validate valid payloads and reject empty `imageBase64` or out-of-range symptoms.
  </done>
</task>

<task type="auto">
  <name>Build deterministic synthetic clinical skin-lesion PNG fixture generator</name>
  <files>
    server/fixtures/clinicalSamples.ts
  </files>
  <action>
    Create `server/fixtures/clinicalSamples.ts` using pure-JS `pngjs` to deterministically synthesize 8 clinical skin-lesion PNG fixtures (224x224 opaque RGBA) paired with realistic default symptom presets for API `/api/samples` and validation tests.

    Steps:
    1. Use relative imports (`../../shared/types`, `../../shared/schemas`) and `PNG` from `'pngjs'`. Never use `Math.random()` or `console.log`.
    2. Implement deterministic 224x224 pixel generators adapted from the validated Phase 1 morphology patterns in `server/engine/__tests__/screeningEngine.test.ts`:
       - `eczema`: multi-patch feathered dry erythematous lesions with micro-roughness and scattered dry flakes; `suggestedSymptoms: { itching: 9, redness: 6, pain: 1, swelling: 2, duration: 'chronic_months' }`
       - `psoriasis`: sharply demarcated central erythematous plaque with bright desaturated keratotic scales; `suggestedSymptoms: { itching: 5, redness: 7, pain: 1, swelling: 2, duration: 'chronic_months' }`
       - `acne`: discrete multi-focal erythematous papules and central pale pustules over warm skin; `suggestedSymptoms: { itching: 1, redness: 7, pain: 6, swelling: 5, duration: 'weeks' }`
       - `tinea`: radial annular erythematous rim (`28 <= dist <= 46`) with clearer central skin (`dist < 28`); `suggestedSymptoms: { itching: 8, redness: 6, pain: 1, swelling: 1, duration: 'weeks' }`
       - `urticaria_contact`: broad uniform diffuse erythematous flush with gentle wave shading and subtle skin texture (in PNG format so `/api/samples` serves uniform `image/png` data URLs); `suggestedSymptoms: { itching: 9, redness: 8, pain: 2, swelling: 7, duration: 'acute_days' }`
       - `pigmented_lesion`: asymmetric irregular-border multi-tonal brown/tan pigmented lesion for ABCDE visual evaluation; `suggestedSymptoms: { itching: 0, redness: 0, pain: 0, swelling: 0, duration: 'chronic_months' }`
       - `healthy`: intact balanced skin tone with mild natural illumination variation and fine pore micro-texture; `suggestedSymptoms: { itching: 0, redness: 0, pain: 0, swelling: 0, duration: 'acute_days' }`
       - `low_quality_blurry_dark`: dim smooth Gaussian blur gradient without micro-texture (`R` ~24–38, `G` ~17–26, `B` ~14–21) so `assessImageQuality` triggers BOTH underexposure (`rawBrightness < 42`) and blur/low-contrast (`rawSharpness < 18`, `rawContrast < 9`), yielding `quality.passed === false` and `uncertainty.isUncertain === true`; `expectedCondition: null`, `qualityExpectation: 'low_quality'`, `suggestedSymptoms: { itching: 4, redness: 5, pain: 1, swelling: 1, duration: 'weeks' }`
    3. Encode each sample once into a `Buffer` and `data:image/png;base64,...` string, validate each preset with `ClinicalSampleSchema.parse`, and store in a memoized internal registry (`CLINICAL_SAMPLES` exported as `readonly ClinicalSample[]` in exact ID order `['eczema', 'psoriasis', 'acne', 'tinea', 'urticaria_contact', 'pigmented_lesion', 'healthy', 'low_quality_blurry_dark']` + buffer lookup map).
    4. Export:
       - `CLINICAL_SAMPLES: readonly ClinicalSample[]`
       - `getClinicalSampleById(id: string): ClinicalSample | undefined`
       - `getClinicalSampleBuffer(id: string): Buffer | undefined`

    AVOID: Calling `Math.random()`, reading external image files from disk, or encoding JPEG for `/api/samples` (keep all preset `dataUrl` values consistent `data:image/png;base64,...`).
    USE: Deterministic integer/trigonometric synthesis + memoized buffers so repeated calls to `GET /api/samples` return bit-identical PNG data URLs in <1ms.
  </action>
  <verify>
    npm run typecheck; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; npx tsx -e "import { CLINICAL_SAMPLES, getClinicalSampleBuffer } from './server/fixtures/clinicalSamples'; import { runScreeningPipeline } from './server/engine/screenPipeline'; if (CLINICAL_SAMPLES.length !== 8) throw new Error('Expected 8 samples'); for (const s of CLINICAL_SAMPLES) { const buf = getClinicalSampleBuffer(s.id); if (!buf) throw new Error('Missing buffer ' + s.id); const res = runScreeningPipeline(buf, s.suggestedSymptoms); if (s.qualityExpectation === 'clear') { if (!res.quality.passed) throw new Error('Quality failed ' + s.id); if (res.condition !== s.expectedCondition) throw new Error('Mismatch ' + s.id + ' got ' + res.condition); } else { if (res.quality.passed) throw new Error('Expected quality failure ' + s.id); if (!res.uncertainty.isUncertain) throw new Error('Expected uncertainty ' + s.id); } } console.log('All 8 clinical samples verified')"
  </verify>
  <done>
    All 8 synthetic PNG samples validate against `ClinicalSampleSchema`, each of the 7 clear samples screens to its `expectedCondition` with `quality.passed === true`, and `low_quality_blurry_dark` fails the quality gate and flags `uncertainty.isUncertain === true`.
  </done>
</task>

<task type="auto">
  <name>Implement Express API server (server/app.ts) and HTTP entrypoint (server/index.ts)</name>
  <files>
    server/app.ts
    server/index.ts
  </files>
  <action>
    Create `server/app.ts` exporting `createApp` and `MAX_IMAGE_BYTES`, and `server/index.ts` as the standalone server entrypoint.

    Steps:
    1. In `server/app.ts`, use relative imports (`../shared/schemas`, `../shared/types`, `./engine/screenPipeline`, `./engine/imageDecoder`, `./engine/recommendations`, `./fixtures/clinicalSamples`), `express`, `cors`, `multer`, `fs`, `path`, `fileURLToPath`, and `ZodError`:
       - Define `export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;` (10 MB) and `export interface CreateAppOptions { staticDir?: string | false }`.
       - Configure `multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_IMAGE_BYTES, files: 1 } })` using `.fields([{ name: 'image', maxCount: 1 }, { name: 'file', maxCount: 1 }])` wrapped cleanly to forward `MulterError` into `next(err)`.
       - Configure `cors()` and `express.json({ limit: '15mb' })` (allows 10 MB binary as ~13.7 MB base64 + symptoms).
       - Implement `GET /api/health` returning `200` `HealthResponse` (`status: 'ok'`, `service: 'skincare-ai-screening'`, `version: '1.0.0'`, `model: 'Hybrid-CNN-ViT-Multimodal-v1'`, `ieeeReference: IEEE_2026_COMPARISON.doi`, `conditionCount: CONDITION_CATALOG.length`, `timestamp: new Date().toISOString()`).
       - Implement `GET /api/conditions` returning `200` `ConditionsResponse` (`conditions: CONDITION_CATALOG`, `ieeeComparison: IEEE_2026_COMPARISON`, `disclaimer: MEDICAL_DISCLAIMER`).
       - Implement `GET /api/samples` returning `200` `SamplesResponse` (`samples: CLINICAL_SAMPLES`).
       - Implement `POST /api/screen`:
         - If `req.is('multipart/form-data')`: run multer upload middleware. Extract file from `files.image?.[0] ?? files.file?.[0]`. If missing, respond `400` (`MISSING_IMAGE`). If `file.mimetype` is non-empty, not `'application/octet-stream'`, and not in `['image/png', 'image/jpeg', 'image/jpg']`, respond `415` (`UNSUPPORTED_MEDIA_TYPE`). Parse symptoms: when `req.body?.symptoms !== undefined`, parse JSON if string (empty string or invalid JSON returns `400` `INVALID_SYMPTOMS_JSON`) or use object directly; only when `req.body?.symptoms === undefined`, fall back to flat body fields (`itching`, `redness`, `pain`, `swelling`, `duration` coerced to `Number` only when defined and non-empty string). Validate via `SymptomInputSchema.safeParse` -> `400` (`VALIDATION_ERROR`) on failure. Decode + screen via `runScreeningPipeline(file.buffer, parsed.data)` and return `200`.
         - Else if `req.is('application/json')`: validate `req.body` via `ScreeningRequestSchema.safeParse` -> `400` (`VALIDATION_ERROR`) on failure. Parse `imageBase64`: if `data:<mime>;base64,<payload>` prefix exists, verify `<mime>` is in `['image/png', 'image/jpeg', 'image/jpg']` (else `415` `UNSUPPORTED_MEDIA_TYPE`). Strip whitespace from payload, verify non-empty strict base64 (`/^[A-Za-z0-9+/]+={0,2}$/` and `length % 4 === 0`, else `400` `INVALID_BASE64`), decode `Buffer.from(payload, 'base64')`, verify `buffer.length > 0` (`400` `EMPTY_IMAGE`) and `buffer.length <= MAX_IMAGE_BYTES` (`413` `PAYLOAD_TOO_LARGE`). Call `runScreeningPipeline(imageBuffer, parsed.data.symptoms)` and return `200`.
         - Else return `415` (`UNSUPPORTED_MEDIA_TYPE`).
         - Map thrown `ImageDecodeError`: `UNSUPPORTED_FORMAT` -> `415` (`UNSUPPORTED_MEDIA_TYPE`); `EMPTY_BUFFER` / `CORRUPT_IMAGE` / `INVALID_DIMENSIONS` -> `400` (`INVALID_IMAGE`). Map `ZodError` -> `400` (`VALIDATION_ERROR`).
       - Add `/api` 404 JSON catch-all (`app.use('/api', (_req, res) => res.status(404).json(...))`) BEFORE static middleware so unknown API paths never receive HTML.
       - Resolve static build folder via `fileURLToPath(new URL('..', import.meta.url))`: prefer `dist/client` (matching `vite.config.ts` `outDir: '../dist/client'`), fallback to `client/dist`. When `options.staticDir !== false` and a resolved `staticDir` contains `index.html` AND (`process.env.NODE_ENV === 'production'` || `typeof options.staticDir === 'string'` || `fs.existsSync(path.join(resolvedDir, 'index.html'))`), mount `express.static(resolvedDir)` and `app.get('*', ...)` sending `index.html` (ensuring paths starting with `/api` are skipped).
       - Add central Express 4-arg error middleware handling `multer.MulterError` (`LIMIT_FILE_SIZE` -> `413`, others -> `400`), `entity.too.large` / `status === 413` -> `413`, JSON `SyntaxError` with `'body' in err` -> `400` (`INVALID_JSON`), and unexpected errors -> `500` JSON without stack traces.
    2. In `server/index.ts`:
       - Support optional `--prod` CLI arg (`if (process.argv.includes('--prod') && !process.env.NODE_ENV) process.env.NODE_ENV = 'production'`).
       - Read `port = Number(process.env.PORT ?? 3001) || 3001`, create app with `createApp()`, start listening on `port`, log startup via `console.info(...)` (avoid `console.log`), and handle `SIGINT` / `SIGTERM` gracefully with `server.close(() => process.exit(0))`.

    AVOID: Using `__dirname` (fails in ESM `"type": "module"`), `console.log` in server source files, or hardcoding only `client/dist` (remember `vite.config.ts` outputs to `dist/client`).
    USE: Relative module imports in `server/app.ts` and `server/index.ts` so `tsx` runs cleanly without custom loader flags, and ephemeral `port = 0` friendly `createApp()` factory for tests.
  </action>
  <verify>
    npm run typecheck; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; npx tsx -e "import { createApp } from './server/app'; import { CLINICAL_SAMPLES } from './server/fixtures/clinicalSamples'; (async () => { const app = createApp({ staticDir: false }); const srv = app.listen(0, '127.0.0.1'); await new Promise(r => srv.once('listening', r)); const addr = srv.address(); const port = typeof addr === 'object' ? addr?.port : 0; if (!port) throw new Error('No port'); const base = 'http://127.0.0.1:' + port; try { const h = await fetch(base + '/api/health'); if (h.status !== 200) throw new Error('health ' + h.status); const c = await fetch(base + '/api/conditions'); if (c.status !== 200) throw new Error('conditions ' + c.status); const s = await fetch(base + '/api/samples'); const sJson = await s.json(); if (sJson.samples.length !== 8) throw new Error('samples count'); const sample = CLINICAL_SAMPLES[0]; const sc = await fetch(base + '/api/screen', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ imageBase64: sample.dataUrl, symptoms: sample.suggestedSymptoms }) }); if (sc.status !== 200) throw new Error('screen ' + sc.status); const scJson = await sc.json(); if (scJson.condition !== sample.expectedCondition) throw new Error('cond mismatch'); console.log('Express smoke verified:', scJson.condition); } finally { srv.close(); } })().catch((err) => { console.error(err); process.exit(1); })"
  </verify>
  <done>
    `npm run typecheck` exits 0 and live HTTP smoke test against `createApp` verifies `GET /api/health`, `GET /api/conditions`, `GET /api/samples` (8 samples), and `POST /api/screen` returning 200 with accurate screening output.
  </done>
</task>

## Must-Haves
After all tasks complete, verify:
- [ ] `npm run typecheck` exits 0 across `shared/`, `server/`, and `client/`
- [ ] `CLINICAL_SAMPLES` deterministically yields 8 schema-valid PNG presets including all 7 conditions and a low-quality blurry/dark sample
- [ ] `server/app.ts` exposes `/api/health`, `/api/conditions`, `/api/samples`, and `/api/screen` (multipart + JSON) with 400/413/415/404 error handling and static asset serving
- [ ] `server/index.ts` boots cleanly and avoids `console.log` and `__dirname`

## Success Criteria
- [ ] All tasks verified passing
- [ ] Must-haves confirmed
- [ ] No regressions in Phase 1 `npm run test:run` tests
