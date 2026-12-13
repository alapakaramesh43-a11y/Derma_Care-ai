---
phase: 3
plan: 01
wave: 1
depends_on: []
files_modified:
  - vitest.config.ts
  - client/src/lib/api.ts
  - client/src/lib/__tests__/api.test.ts
  - client/src/components/ImageCapturePanel.tsx
  - client/src/components/SymptomIntakeForm.tsx
  - client/src/App.tsx
autonomous: true
gap_closure: false

must_haves:
  truths:
    - "Typed frontend API service validates /api/health, /api/conditions, /api/samples, and /api/screen responses against shared Zod schemas and surfaces structured ApiClientError details"
    - "ImageCapturePanel supports PNG/JPEG drag-and-drop and file picker upload (with client-side MIME/10MB validation), live webcam snapshot capture via getUserMedia with graceful fallback, and curated clinical sample preset selection from GET /api/samples"
    - "SymptomIntakeForm captures itching, redness, pain, swelling (0-10) and onset duration (acute_days, weeks, chronic_months) and syncs with suggestedSymptoms when a sample preset is chosen"
    - "Clinical shell and header display Velammal Institute of Technology Dept. of CSE (2026-2027) badge, IEEE ICCMC 2026 citation, live API status indicator, and mandatory preliminary educational screening disclaimer"
  artifacts:
    - "vitest.config.ts"
    - "client/src/lib/api.ts"
    - "client/src/lib/__tests__/api.test.ts"
    - "client/src/components/ImageCapturePanel.tsx"
    - "client/src/components/SymptomIntakeForm.tsx"
    - "client/src/App.tsx"
  key_links:
    - "client/src/lib/api.ts validates API responses with @shared/schemas and dispatches multipart FormData for File/Blob captures and JSON base64 for sample presets"
    - "client/src/components/ImageCapturePanel.tsx notifies App.tsx of image selection and applies sample.suggestedSymptoms to SymptomIntakeForm"
    - "client/src/App.tsx coordinates /api/health, /api/samples, /api/conditions, and POST /api/screen end-to-end"
---

# Plan 3.1: Typed Frontend API Service, Clinical Shell & Multimodal Intake Panel

## Objective
Create the typed frontend API client (`client/src/lib/api.ts`) backed by shared Zod contracts, build the multimodal intake components (`ImageCapturePanel` for PNG/JPEG drag-and-drop upload, live webcam snapshot capture, and curated clinical sample presets; `SymptomIntakeForm` for `itching`, `redness`, `pain`, `swelling`, and `duration`), and establish the clinical application shell (`client/src/App.tsx`) featuring the Velammal Institute of Technology Dept. of CSE (2026–2027) header badge, live API status indicator, and prominent preliminary-screening medical disclaimer.

Purpose: Deliver a working, end-to-end multimodal intake flow wired to the verified Phase 2 Express API so Plan 3.2 can plug in the full explainability, heatmap, care, triage, and IEEE comparison workspace without reworking API or intake state.
Output: `client/src/lib/api.ts`, `client/src/lib/__tests__/api.test.ts`, `vitest.config.ts`, `client/src/components/ImageCapturePanel.tsx`, `client/src/components/SymptomIntakeForm.tsx`, and updated `client/src/App.tsx`.

## Context
Load these files for context:
- .gsd/SPEC.md
- .gsd/ROADMAP.md
- .gsd/REQUIREMENTS.md
- shared/types.ts
- shared/schemas.ts
- server/app.ts
- vite.config.ts
- vitest.config.ts
- tailwind.config.ts
- client/src/App.tsx

## Tasks

<task type="auto">
  <name>Build typed frontend API client, shared intake constants, and Vitest unit tests</name>
  <files>
    vitest.config.ts
    client/src/lib/api.ts
    client/src/lib/__tests__/api.test.ts
  </files>
  <action>
    Implement the typed frontend API service and pure validation helpers in `client/src/lib/api.ts`, configure `vitest.config.ts` to include client unit tests, and add comprehensive mocked-fetch + validation unit tests in `client/src/lib/__tests__/api.test.ts`.

    Steps:
    1. Update `vitest.config.ts` `test.include` array to `['server/**/*.test.ts', 'shared/**/*.test.ts', 'client/**/*.test.ts']` (keeping `environment: 'node'`).
    2. In `client/src/lib/api.ts`:
       - Export `MAX_IMAGE_BYTES = 10 * 1024 * 1024` (matching `server/app.ts`), `ALLOWED_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/jpg'])`, and `ALLOWED_IMAGE_EXTENSIONS = ['.png', '.jpg', '.jpeg']`.
       - Export `DEFAULT_SYMPTOMS: SymptomInput` (`{ itching: 3, redness: 3, pain: 1, swelling: 1, duration: 'weeks' }`), `SYMPTOM_SLIDER_SPECS` (array covering `itching`, `redness`, `pain`, `swelling` with labels and clinical anchor hints), and `SYMPTOM_DURATION_OPTIONS` (`acute_days`, `weeks`, `chronic_months` with display labels & subtext) so UI components render uniformly without duplicated JSX.
       - Export `ApiClientError extends Error` with `status: number`, `code: string`, and optional `details?: unknown`.
       - Export `validateImageFile(file: { name: string; type: string; size: number }): { valid: true } | { valid: false; reason: string }`: reject empty files (`size <= 0`), files exceeding `MAX_IMAGE_BYTES`, and unsupported formats (check normalized `type` against `ALLOWED_IMAGE_MIMES` when non-empty and not `'application/octet-stream'`, and otherwise check lowercase filename extension against `ALLOWED_IMAGE_EXTENSIONS`).
       - Export `ScreenSubmissionPayload = { kind: 'file'; file: Blob; filename: string; symptoms: SymptomInput } | { kind: 'base64'; imageBase64: string; symptoms: SymptomInput }`.
       - Implement shared `requestJson<T>(url: string, init: RequestInit | undefined, schema: z.ZodType<T>): Promise<T>` that parses JSON safely, maps non-2xx responses via `ApiErrorResponseSchema.safeParse` into `ApiClientError` (falling back gracefully if non-JSON error text), and parses 2xx bodies with `schema.parse`.
       - Export `fetchHealth()`, `fetchConditions()`, `fetchSamples()`, and `screenSkin(payload: ScreenSubmissionPayload)`:
         - For `payload.kind === 'file'`, build a `FormData` with `formData.append('image', payload.file, payload.filename)` and `formData.append('symptoms', JSON.stringify(payload.symptoms))`, sending `POST /api/screen` without setting a manual `Content-Type` header.
         - For `payload.kind === 'base64'`, send `POST /api/screen` with `headers: { 'Content-Type': 'application/json' }` and `JSON.stringify({ imageBase64: payload.imageBase64, symptoms: payload.symptoms })`.
    3. In `client/src/lib/__tests__/api.test.ts`:
       - Import `describe, it, expect, vi, afterEach` from `'vitest'`, and test `validateImageFile` (accepts PNG/JPEG, rejects empty, rejects >10MB, rejects WebP/GIF/PDF), `fetchHealth`/`fetchConditions`/`fetchSamples` schema parsing, `screenSkin` multipart `FormData` vs JSON `imageBase64` dispatch using `vi.spyOn(globalThis, 'fetch')`, and `ApiClientError` handling for HTTP 400/415 server error payloads.

    AVOID: Manually setting `'Content-Type': 'multipart/form-data'` on `FormData` requests because doing so omits the multipart boundary and breaks Express/Multer parsing.
    AVOID: Using Node-only imports (`node:fs`, `node:path`) inside `client/src/` files so `tsconfig.json` and Vite browser builds remain strictly browser-safe.
    USE: Existing `@shared/schemas` (`HealthResponseSchema`, `ConditionsResponseSchema`, `SamplesResponseSchema`, `ScreeningResultSchema`, `ApiErrorResponseSchema`) to validate every API boundary cleanly.
  </action>
  <verify>
    npm run typecheck
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    npm test -- client/src/lib/__tests__/api.test.ts
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
  </verify>
  <done>
    `npm run typecheck` exits 0 and `client/src/lib/__tests__/api.test.ts` passes all unit tests covering file validation, Zod response validation, FormData vs JSON request building, and `ApiClientError` handling.
  </done>
</task>

<task type="auto">
  <name>Build ImageCapturePanel and SymptomIntakeForm multimodal intake components</name>
  <files>
    client/src/components/ImageCapturePanel.tsx
    client/src/components/SymptomIntakeForm.tsx
  </files>
  <action>
    Create the multimodal image capture panel (`ImageCapturePanel.tsx`) and 5-symptom intake form (`SymptomIntakeForm.tsx`) with clean accessible controls, strict file validation, and safe resource cleanup.

    Steps:
    1. In `client/src/components/ImageCapturePanel.tsx`:
       - Export `CapturedImageSelection`:
         `{ source: 'upload' | 'webcam' | 'sample'; label: string; previewUrl: string; submission: { kind: 'file'; file: Blob; filename: string } | { kind: 'base64'; imageBase64: string }; sampleId?: string; sampleMeta?: ClinicalSample }`.
       - Props: `selectedImage: CapturedImageSelection | null`, `onSelectImage: (next: CapturedImageSelection | null) => void`, `samples: ClinicalSample[]`, `samplesLoading: boolean`, `samplesError: string | null`, `onRetrySamples: () => void`, `onApplySuggestedSymptoms: (symptoms: SymptomInput, sampleTitle: string) => void`, `disabled?: boolean`.
       - Render 3 clean mode tabs (`upload` = Upload Photo, `webcam` = Live Webcam, `samples` = Clinical Samples):
         - **Upload Photo**: Drag-and-drop dropzone (`onDragOver`, `onDragLeave`, `onDrop`) + file input (`accept="image/png,image/jpeg,.png,.jpg,.jpeg"`). Validate via `validateImageFile(file)`; show inline error banner on invalid MIME/extension/size; on valid file create an object URL via `URL.createObjectURL(file)` and track/revoke previous `blob:` URLs via ref + `useEffect` cleanup on change/unmount.
         - **Live Webcam**: Detect `typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia)`. Provide "Start Camera" button requesting `{ video: { facingMode: 'environment', width: { ideal: 640 }, height: { ideal: 640 } } }` (with fallback to `{ video: true }`). Display live `<video ref={videoRef} autoPlay playsInline muted />` inside a square framing guide (`aspect-square`). "Capture Snapshot" crops the central square (`min(videoWidth, videoHeight)`) onto an offscreen `<canvas>` (448×448), generates PNG `Blob` via `canvas.toBlob(..., 'image/png')` + `dataUrl`, stops camera tracks immediately (`stream.getTracks().forEach(t => t.stop())`), and selects `source: 'webcam'`. Handle permission denied (`NotAllowedError`), no camera (`NotFoundError`), or unsupported browser with a clear non-blocking fallback message directing the user to Upload Photo or Clinical Samples. Always stop media tracks on mode switch or unmount.
         - **Clinical Samples**: Render loading skeleton when `samplesLoading`, retry banner if `samplesError`, and responsive 2-column grid of all `samples` from `GET /api/samples`. Each card shows the 224×224 thumbnail (`sample.dataUrl`), `sample.title`, short `sample.description`, and quality expectation pill (`Clear` vs `Low-Quality Test` when `sample.qualityExpectation === 'low_quality'`). Clicking a card selects `{ source: 'sample', label: sample.title, previewUrl: sample.dataUrl, submission: { kind: 'base64', imageBase64: sample.dataUrl }, sampleId: sample.id, sampleMeta: sample }` and invokes `onApplySuggestedSymptoms(sample.suggestedSymptoms, sample.title)`.
       - Render an "Active Screening Input" preview strip whenever `selectedImage` is non-null showing thumbnail, source badge, label, and "Clear" button.
    2. In `client/src/components/SymptomIntakeForm.tsx`:
       - Props: `symptoms: SymptomInput`, `onChange: (next: SymptomInput) => void`, `onReset: () => void`, `onSubmit: () => void`, `canSubmit: boolean`, `isSubmitting: boolean`, `appliedPresetTitle?: string | null`.
       - Map over `SYMPTOM_SLIDER_SPECS` from `@client/lib/api` to render 0–10 range sliders (`itching`, `redness`, `pain`, `swelling`) with visible numeric badge (`{value}/10`), severity tier label (`None`, `Mild`, `Moderate`, `Severe`), and accessible `htmlFor`/`id`.
       - Map over `SYMPTOM_DURATION_OPTIONS` to render 3 clickable duration pills (`acute_days`, `weeks`, `chronic_months`) with `aria-pressed` state.
       - Show a subtle badge when `appliedPresetTitle` is set (noting preset symptoms were loaded and can still be adjusted manually).
       - Render "Reset Symptoms" button and primary "Run Multimodal Screening" CTA button (`disabled={!canSubmit || isSubmitting}`, displaying clear loading indicator while screening is running).

    AVOID: Leaving webcam `MediaStream` tracks active when switching tabs or unmounting, and avoid leaking `URL.createObjectURL` strings on repeated uploads.
    USE: Uniform array-driven rendering from `SYMPTOM_SLIDER_SPECS` and `SYMPTOM_DURATION_OPTIONS` instead of copy-pasting 4 separate slider blocks.
  </action>
  <verify>
    npm run typecheck
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    foreach ($f in @('client/src/components/ImageCapturePanel.tsx', 'client/src/components/SymptomIntakeForm.tsx')) { if (-not (Test-Path $f)) { throw "Missing expected file: $f" } }
  </verify>
  <done>
    Both `ImageCapturePanel.tsx` and `SymptomIntakeForm.tsx` exist, pass `tsc --noEmit` with zero errors, and implement all 3 image capture modes plus all 5 symptom controls.
  </done>
</task>

<task type="auto">
  <name>Build clinical app shell, academic header, medical disclaimer, and live intake wiring in App.tsx</name>
  <files>
    client/src/App.tsx
  </files>
  <action>
    Replace the Phase 1 stub in `client/src/App.tsx` with the complete responsive clinical shell, institutional header, mandatory preliminary-screening disclaimer banner, live backend bootstrap (`fetchHealth`, `fetchSamples`, `fetchConditions`), and wired Multimodal Intake -> `screenSkin()` workflow with an interim screening summary card (to be expanded into the full explainability & care workspace in Plan 3.2).

    Steps:
    1. On mount (`useEffect`), load `fetchHealth()`, `fetchSamples()`, and `fetchConditions()` using `Promise.allSettled` (with abort/mounted guard) plus standalone retry helpers (`reloadSamples`, `reloadConditions`).
    2. Render a responsive clinical `<header>` containing:
       - Institutional badge: `Velammal Institute of Technology · Dept. of CSE (2026–2027)`
       - Platform title: `AI-Based Skin Disease Screening & Care Platform`
       - Academic reference badge: `IEEE ICCMC 2026 Extension · DOI: 10.1109/ICCMC69250.2026.11625204`
       - Live backend status badge showing `health.model` + `{health.conditionCount} Conditions Ready` when `/api/health` succeeds, or a clear non-blocking "API Connecting / Offline" indicator on failure.
       - Workspace navigation tabs (`Screening Workspace` | `IEEE 2026 & Condition Catalog`) marked `print:hidden`.
    3. Render a prominent, persistent **Preliminary Educational Screening Disclaimer** banner directly beneath the header using `MEDICAL_DISCLAIMER` from `@shared/schemas` (`role="note"` and `aria-label="Medical Disclaimer"`).
    4. In the `Screening Workspace` tab, render a 2-column responsive grid (`lg:grid-cols-12`):
       - Left intake column (`lg:col-span-5`): mount `<ImageCapturePanel />` and `<SymptomIntakeForm />`. When `onApplySuggestedSymptoms` fires, update `symptoms` state and `appliedPresetTitle`. When `onSubmit` runs, verify `selectedImage` is present, clear previous `screenError`, set `isSubmitting = true`, call `screenSkin(...)`, store `ScreeningResult` in state, and handle `ApiClientError` or unexpected errors gracefully.
       - Right results column (`lg:col-span-7`):
         - Show error alert if `screenError` is set.
         - Show screening progress card while `isSubmitting`.
         - Show clean getting-started guide card before the first scan (`"Select or capture a skin image and adjust symptom ratings to run multimodal screening"`).
         - When `screeningResult` is present, render a clean interim clinical result summary card showing `conditionLabel`, `uncertainty.calibratedConfidence` %, `quality.passed` status, `triage.headline`, and top 3 probabilities (which Plan 3.2 will replace with the full `UncertaintyQualityBanner`, `AttentionHeatmapViewer`, `ExplainabilityBreakdown`, `CareNutritionPanel`, and `TriageGuidanceCard`).
    5. In the `IEEE 2026 & Condition Catalog` tab, render an interim list from `conditionsData` (showing IEEE title/DOI and the 7 conditions) that Plan 3.2 upgrades with `<IeeeComparisonCatalog />`.

    AVOID: Crashing the UI if `/api/health` or `/api/samples` returns an error on startup — display recoverable error banners with Retry actions instead.
    USE: Clean Tailwind `clinical-*` theme tokens from `tailwind.config.ts` and `lucide-react` icons verified by `npm run typecheck`.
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
    `npm run typecheck` exits 0, `npm run build` bundles `dist/client` cleanly, and `npm test` passes all existing 32 tests plus new `client/src/lib/__tests__/api.test.ts` tests with 0 failures.
  </done>
</task>

## Must-Haves
After all tasks complete, verify:
- [ ] `client/src/lib/api.ts` validates `/api/health`, `/api/conditions`, `/api/samples`, and `/api/screen` against `@shared/schemas` and handles both `FormData` and JSON `imageBase64` payloads
- [ ] `ImageCapturePanel` handles PNG/JPEG upload, webcam `getUserMedia` capture with graceful fallback, and clinical sample presets with `suggestedSymptoms` sync
- [ ] `SymptomIntakeForm` captures `itching`, `redness`, `pain`, `swelling` (0–10) and `duration` (`acute_days`, `weeks`, `chronic_months`)
- [ ] `client/src/App.tsx` displays Velammal Institute of Technology CSE (2026–2027) badge, mandatory preliminary-screening disclaimer, live API health badge, and working intake-to-screening loop

## Success Criteria
- [ ] All 3 tasks verified passing
- [ ] `npm run typecheck`, `npm run build`, and `npm test` all exit 0 with zero regressions
